const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../database/db');
const { authenticate, isAdmin, isAgent } = require('../middleware/auth');

const router = express.Router();

/**
 * Resolve an active agent for a withdrawal: either validate the requested agent_id
 * or pick an active online agent prioritizing those with enough net cash on hand.
 */
async function resolveWithdrawalAgent(requestedAgentId, amount, currentUserId = null) {
  if (requestedAgentId) {
    const agentRes = await query(
      `SELECT a.id, a.user_id, a.agent_code, a.display_name, a.phone_number,
        a.payment_method, a.payment_account, a.is_online, a.is_active
       FROM agents a
       JOIN users u ON u.id = a.user_id
       WHERE a.id = $1 AND a.is_active = true AND u.account_status = 'active'`,
      [requestedAgentId]
    );
    return agentRes.rows[0] || null;
  }

  const autoRes = await query(
    `SELECT a.id, a.user_id, a.agent_code, a.display_name, a.phone_number,
      a.payment_method, a.payment_account, a.is_online
     FROM agents a
     JOIN users u ON u.id = a.user_id
     WHERE a.is_active = true AND u.account_status = 'active'
     ORDER BY
       (a.user_id <> COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)) DESC,
       ((COALESCE((SELECT SUM(d.amount) FROM deposits d WHERE d.agent_id = a.id AND d.status = 'approved'), 0)
         - COALESCE((SELECT SUM(w.amount) FROM withdrawals w WHERE w.agent_id = a.id AND w.status = 'completed'), 0)) >= $1) DESC,
       a.is_online DESC,
       (COALESCE((SELECT SUM(d.amount) FROM deposits d WHERE d.agent_id = a.id AND d.status = 'approved'), 0)
        - COALESCE((SELECT SUM(w.amount) FROM withdrawals w WHERE w.agent_id = a.id AND w.status = 'completed'), 0)) DESC,
       RANDOM()
     LIMIT 1`,
    [Number.isFinite(Number(amount)) ? Number(amount) : 0, currentUserId || null]
  );
  return autoRes.rows[0] || null;
}

// GET /api/withdrawals/agents — list active agents for withdrawals
router.get('/agents', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.id, a.agent_code, a.display_name, a.phone_number,
        a.payment_method, a.payment_account, a.is_online
       FROM agents a
       JOIN users u ON u.id = a.user_id
       WHERE a.is_active = true AND u.account_status = 'active'
       ORDER BY a.is_online DESC, a.display_name ASC`
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// GET /api/withdrawals/random-agent — assign an active agent for withdrawal
router.get('/random-agent', authenticate, async (req, res, next) => {
  try {
    const requestedAmount = parseFloat(req.query.amount) || 0;
    const agent = await resolveWithdrawalAgent(null, requestedAmount, req.user.id);
    if (!agent) {
      return res.status(404).json({ success: false, message: 'No active agents available' });
    }
    const { user_id, ...publicAgent } = agent;
    res.json({ success: true, data: publicAgent });
  } catch (error) {
    next(error);
  }
});

// POST /api/withdrawals — request a withdrawal through an agent
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { amount, payment_method, payment_account, account_name, agent_id } = req.body;

    if (amount === undefined || amount === null || !payment_account) {
      return res.status(400).json({ success: false, message: 'amount and payment_account are required' });
    }

    const normalizedMethod = payment_method ? String(payment_method).trim() : 'TeleBirr';
    if (normalizedMethod.toLowerCase() !== 'telebirr') {
      return res.status(400).json({ success: false, message: 'Only TeleBirr is supported for withdrawals' });
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid withdrawal amount' });
    }
    const cleanAmount = +parsedAmount.toFixed(2);

    const settingsRes = await query(
      "SELECT key, value FROM platform_settings WHERE key IN ('min_withdrawal_etb', 'max_withdrawal_etb')"
    );
    const settingsMap = Object.fromEntries(settingsRes.rows.map(r => [r.key, parseFloat(r.value)]));
    const minWith = settingsMap.min_withdrawal_etb || parseFloat(process.env.MIN_WITHDRAWAL_ETB) || 50;
    const maxWith = settingsMap.max_withdrawal_etb || parseFloat(process.env.MAX_WITHDRAWAL_ETB) || 10000;

    if (cleanAmount < minWith || cleanAmount > maxWith) {
      return res.status(400).json({
        success: false,
        message: `Withdrawal must be between ${minWith} and ${maxWith} ETB`,
      });
    }

    const assignedAgent = await resolveWithdrawalAgent(agent_id, cleanAmount, req.user.id);
    if (!assignedAgent) {
      return res.status(404).json({
        success: false,
        message: agent_id ? 'Agent not found or inactive' : 'No active agents available to process withdrawal',
      });
    }

    const withdrawalId = uuidv4();

    const result = await withTransaction(async (client) => {
      // Lock wallet row to prevent concurrent over-withdrawals
      const walletRes = await client.query(
        'SELECT id, available_balance FROM wallets WHERE user_id = $1 FOR UPDATE',
        [req.user.id]
      );
      if (walletRes.rows.length === 0) {
        return { errorStatus: 404, errorMessage: 'Wallet not found' };
      }

      const available = parseFloat(walletRes.rows[0].available_balance || 0);
      if (available < cleanAmount) {
        return { errorStatus: 400, errorMessage: 'Insufficient balance' };
      }

      const pending = await client.query(
        "SELECT COUNT(*) FROM withdrawals WHERE user_id = $1 AND status IN ('pending','approved','processing')",
        [req.user.id]
      );
      if (parseInt(pending.rows[0].count) >= 2) {
        return { errorStatus: 429, errorMessage: 'You have pending withdrawals. Please wait.' };
      }

      // Lock the funds immediately
      await client.query(
        `UPDATE wallets SET available_balance = available_balance - $1,
         locked_balance = locked_balance + $1, updated_at = NOW() WHERE user_id = $2`,
        [cleanAmount, req.user.id]
      );

      await client.query(
        `INSERT INTO withdrawals (id, idempotency_key, user_id, agent_id, amount, payment_method,
          payment_account, account_name, status, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)`,
        [withdrawalId, uuidv4(), req.user.id, assignedAgent.id, cleanAmount, 'TeleBirr',
         String(payment_account).trim(), account_name ? String(account_name).trim() : null,
         process.env.DEMO_MODE === 'true']
      );

      await client.query(
        `INSERT INTO notifications (user_id, title, message, type, metadata)
         VALUES ($1, 'New Withdrawal Request', $2, 'info', $3)`,
        [
          assignedAgent.user_id,
          `New withdrawal for ${cleanAmount} ETB from ${req.user.player_id} (${String(payment_account).trim()})`,
          JSON.stringify({ withdrawal_id: withdrawalId, amount: cleanAmount, payment_account: String(payment_account).trim() }),
        ]
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'withdrawal_requested', 'withdrawal', $2, $3)",
        [req.user.id, withdrawalId, JSON.stringify({ agent_id: assignedAgent.id, amount: cleanAmount })]
      );

      return { ok: true };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ success: false, message: result.errorMessage });
    }

    res.status(201).json({
      success: true,
      message: 'Withdrawal request submitted. Waiting for agent processing.',
      data: {
        withdrawal_id: withdrawalId,
        status: 'pending',
        agent_id: assignedAgent.id,
        agent_name: assignedAgent.display_name,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/withdrawals — user's withdrawal history
router.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 10);
    const offset = (page - 1) * limit;

    const countRes = await query('SELECT COUNT(*) FROM withdrawals WHERE user_id = $1', [req.user.id]);
    const result = await query(
      `SELECT w.id, w.amount, w.payment_method, w.payment_account, w.account_name, w.status,
        w.rejection_reason, w.transaction_reference, w.created_at, w.updated_at,
        a.display_name as agent_name, a.agent_code, a.phone_number as agent_phone
       FROM withdrawals w
       LEFT JOIN agents a ON a.id = w.agent_id
       WHERE w.user_id = $1
       ORDER BY w.created_at DESC LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );

    res.json({
      success: true,
      data: {
        withdrawals: result.rows,
        pagination: {
          page, limit,
          total: parseInt(countRes.rows[0].count),
          pages: Math.ceil(parseInt(countRes.rows[0].count) / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// AGENT ROUTES
// ============================================================

// GET /api/withdrawals/agent/pending — withdrawals assigned to this agent (or all for admin)
router.get('/agent/pending', authenticate, isAgent, async (req, res, next) => {
  try {
    const agentRes = await query('SELECT id FROM agents WHERE user_id = $1', [req.user.id]);
    const isAdminUser = ['admin', 'superadmin'].includes(req.user.role);

    if (agentRes.rows.length === 0 && !isAdminUser) {
      return res.status(403).json({ success: false, message: 'Not an authorized agent' });
    }

    let result;
    if (agentRes.rows.length > 0) {
      result = await query(
        `SELECT w.id, w.amount, w.payment_method, w.payment_account, w.account_name,
          w.status, w.created_at, w.updated_at,
          u.full_name as player_name, u.phone_number as player_phone, u.player_id
         FROM withdrawals w
         JOIN users u ON u.id = w.user_id
         WHERE w.agent_id = $1 AND w.status IN ('pending','approved','processing')
         ORDER BY w.created_at ASC`,
        [agentRes.rows[0].id]
      );
    } else {
      result = await query(
        `SELECT w.id, w.amount, w.payment_method, w.payment_account, w.account_name,
          w.status, w.created_at, w.updated_at,
          u.full_name as player_name, u.phone_number as player_phone, u.player_id,
          a.display_name as agent_name
         FROM withdrawals w
         JOIN users u ON u.id = w.user_id
         LEFT JOIN agents a ON a.id = w.agent_id
         WHERE w.status IN ('pending','approved','processing')
         ORDER BY w.created_at ASC`
      );
    }

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// GET /api/withdrawals/agent/stats — withdrawal & net cash stats for the agent panel
router.get('/agent/stats', authenticate, isAgent, async (req, res, next) => {
  try {
    const agentRes = await query('SELECT id FROM agents WHERE user_id = $1', [req.user.id]);
    const isAdminUser = ['admin', 'superadmin'].includes(req.user.role);

    if (agentRes.rows.length === 0 && !isAdminUser) {
      return res.status(403).json({ success: false, message: 'Not an authorized agent' });
    }

    if (agentRes.rows.length > 0) {
      const agentId = agentRes.rows[0].id;
      const statsRes = await query(
        `SELECT
          (SELECT COUNT(*) FROM withdrawals WHERE agent_id = $1 AND status = 'completed' AND processed_at >= DATE_TRUNC('day', NOW())) as completed_today,
          (SELECT COUNT(*) FROM withdrawals WHERE agent_id = $1 AND status = 'completed') as completed_withdrawals,
          (SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE agent_id = $1 AND status = 'completed') as total_withdrawn,
          (SELECT COUNT(*) FROM deposits WHERE agent_id = $1 AND status = 'approved') as approved_deposits,
          (SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE agent_id = $1 AND status = 'approved') as total_deposited`,
        [agentId]
      );
      const row = statsRes.rows[0];
      const totalDeposited = parseFloat(row.total_deposited || 0);
      const totalWithdrawn = parseFloat(row.total_withdrawn || 0);
      return res.json({
        success: true,
        data: {
          completed_today: parseInt(row.completed_today),
          completed_withdrawals: parseInt(row.completed_withdrawals),
          total_withdrawn: totalWithdrawn,
          approved_deposits: parseInt(row.approved_deposits),
          total_deposited: totalDeposited,
          net_balance: +(totalDeposited - totalWithdrawn).toFixed(2),
        },
      });
    }

    const adminStatsRes = await query(
      `SELECT
        (SELECT COUNT(*) FROM withdrawals WHERE status = 'completed' AND processed_at >= DATE_TRUNC('day', NOW())) as completed_today,
        (SELECT COUNT(*) FROM withdrawals WHERE status = 'completed') as completed_withdrawals,
        (SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE status = 'completed') as total_withdrawn,
        (SELECT COUNT(*) FROM deposits WHERE status = 'approved') as approved_deposits,
        (SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE status = 'approved') as total_deposited`
    );
    const row = adminStatsRes.rows[0];
    const totalDeposited = parseFloat(row.total_deposited || 0);
    const totalWithdrawn = parseFloat(row.total_withdrawn || 0);
    res.json({
      success: true,
      data: {
        completed_today: parseInt(row.completed_today),
        completed_withdrawals: parseInt(row.completed_withdrawals),
        total_withdrawn: totalWithdrawn,
        approved_deposits: parseInt(row.approved_deposits),
        total_deposited: totalDeposited,
        net_balance: +(totalDeposited - totalWithdrawn).toFixed(2),
      },
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/withdrawals/:id/process — agent (or admin) approves/rejects/completes
router.patch('/:id/process', authenticate, isAgent, async (req, res, next) => {
  try {
    const { action, transaction_reference, rejection_reason } = req.body;

    if (!['approve', 'reject', 'complete'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action' });
    }

    const agentRes = await query('SELECT id FROM agents WHERE user_id = $1', [req.user.id]);
    const isAdminUser = ['admin', 'superadmin'].includes(req.user.role);

    if (agentRes.rows.length === 0 && !isAdminUser) {
      return res.status(403).json({ success: false, message: 'Not an authorized agent' });
    }
    const agentId = agentRes.rows[0]?.id || null;

    const outcome = await withTransaction(async (client) => {
      const wRes = agentId && !isAdminUser
        ? await client.query(
            "SELECT * FROM withdrawals WHERE id = $1 AND agent_id = $2 AND status NOT IN ('completed','rejected','cancelled') FOR UPDATE",
            [req.params.id, agentId]
          )
        : await client.query(
            "SELECT * FROM withdrawals WHERE id = $1 AND status NOT IN ('completed','rejected','cancelled') FOR UPDATE",
            [req.params.id]
          );

      if (wRes.rows.length === 0) {
        return { status: 404, message: 'Withdrawal not found or already processed' };
      }

      const withdrawal = wRes.rows[0];
      const amount = parseFloat(withdrawal.amount);
      const effectiveAgentId = withdrawal.agent_id || agentId;

      if (action === 'approve') {
        if (withdrawal.status !== 'pending') {
          return { status: 400, message: `Cannot approve withdrawal in '${withdrawal.status}' state` };
        }
        await client.query(
          "UPDATE withdrawals SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW() WHERE id = $2",
          [req.user.id, withdrawal.id]
        );
        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'withdrawal_approved', 'withdrawal', $2, $3)",
          [req.user.id, withdrawal.id, JSON.stringify({ agent_id: effectiveAgentId })]
        );
        return { message: 'Withdrawal approved' };
      }

      if (action === 'complete') {
        if (!['pending', 'approved', 'processing'].includes(withdrawal.status)) {
          return { status: 400, message: `Cannot complete withdrawal in '${withdrawal.status}' state` };
        }

        // Funds were already moved from available_balance to locked_balance when requested.
        const walletRes = await client.query(
          'SELECT id, available_balance, locked_balance FROM wallets WHERE user_id = $1 FOR UPDATE',
          [withdrawal.user_id]
        );
        if (walletRes.rows.length === 0) {
          return { status: 404, message: 'Wallet not found' };
        }

        const wallet = walletRes.rows[0];
        const locked = parseFloat(wallet.locked_balance || 0);
        const available = parseFloat(wallet.available_balance || 0);

        if (locked < amount) {
          return { status: 400, message: 'Insufficient locked balance to complete withdrawal' };
        }

        await client.query(
          `UPDATE wallets
           SET locked_balance = locked_balance - $1,
               total_withdrawn = total_withdrawn + $1,
               updated_at = NOW()
           WHERE id = $2`,
          [amount, wallet.id]
        );

        const txRes = await client.query(
          `INSERT INTO wallet_transactions
            (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
             reference_id, reference_type, description, status, is_demo, metadata)
           VALUES ($1,$2,$3,'withdrawal',$4,$5,$6,$7,'withdrawal',$8,'completed',$9,$10)
           RETURNING id`,
          [
            uuidv4(),
            wallet.id,
            withdrawal.user_id,
            amount,
            available,
            available,
            withdrawal.id,
            `Withdrawal completed via ${withdrawal.payment_method}${effectiveAgentId ? ` (agent ${effectiveAgentId})` : ''}`,
            withdrawal.is_demo,
            JSON.stringify({ settled_from_locked: amount, agent_id: effectiveAgentId }),
          ]
        );

        await client.query(
          `UPDATE withdrawals SET status = 'completed',
           agent_id = COALESCE(agent_id, $1),
           processed_by = $2, processed_at = NOW(),
           transaction_reference = $3, wallet_transaction_id = $4, updated_at = NOW()
           WHERE id = $5`,
          [effectiveAgentId, req.user.id, transaction_reference ? String(transaction_reference).trim() : null, txRes.rows[0].id, withdrawal.id]
        );

        if (effectiveAgentId) {
          await client.query(
            'UPDATE agents SET operational_balance = GREATEST(0, operational_balance - $1), updated_at = NOW() WHERE id = $2',
            [amount, effectiveAgentId]
          );
        }

        await client.query(
          "INSERT INTO notifications (user_id, title, message, type) VALUES ($1, 'Withdrawal Completed', $2, 'success')",
          [withdrawal.user_id, `Your withdrawal of ${amount} ETB has been paid out by your agent.`]
        );

        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'withdrawal_completed', 'withdrawal', $2, $3)",
          [req.user.id, withdrawal.id, JSON.stringify({ agent_id: effectiveAgentId, transaction_reference: transaction_reference || null })]
        );

        return { message: 'Withdrawal completed' };
      }

      // reject
      const reasonText = rejection_reason ? String(rejection_reason).trim() : 'Rejected by agent';
      await client.query(
        "UPDATE withdrawals SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(), rejection_reason = $2, updated_at = NOW() WHERE id = $3",
        [req.user.id, reasonText, withdrawal.id]
      );

      // Return locked funds to available
      await client.query(
        `UPDATE wallets
         SET available_balance = available_balance + $1,
             locked_balance = GREATEST(0, locked_balance - $1),
             updated_at = NOW()
         WHERE user_id = $2`,
        [amount, withdrawal.user_id]
      );

      await client.query(
        "INSERT INTO notifications (user_id, title, message, type) VALUES ($1, 'Withdrawal Rejected', $2, 'error')",
        [withdrawal.user_id, `Your withdrawal of ${amount} ETB was rejected. Reason: ${reasonText}`]
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'withdrawal_rejected', 'withdrawal', $2, $3)",
        [req.user.id, withdrawal.id, JSON.stringify({ agent_id: effectiveAgentId, reason: reasonText })]
      );

      return { message: 'Withdrawal rejected' };
    });

    if (outcome.status) {
      return res.status(outcome.status).json({ success: false, message: outcome.message });
    }

    res.json({ success: true, message: outcome.message });
  } catch (error) {
    next(error);
  }
});

// GET /api/withdrawals/admin/all — admin list all withdrawals
router.get('/admin/all', authenticate, isAdmin, async (req, res, next) => {
  try {
    const status = req.query.status;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;

    let where = '';
    const params = [];
    if (status) { params.push(status); where = `WHERE w.status = $${params.length}`; }

    const countRes = await query(`SELECT COUNT(*) FROM withdrawals w ${where}`, params);
    const result = await query(
      `SELECT w.id, w.amount, w.payment_method, w.payment_account, w.account_name,
        w.status, w.rejection_reason, w.created_at, w.updated_at, w.transaction_reference,
        u.full_name, u.phone_number, u.player_id,
        a.display_name as agent_name, a.agent_code
       FROM withdrawals w
       JOIN users u ON u.id = w.user_id
       LEFT JOIN agents a ON a.id = w.agent_id
       ${where}
       ORDER BY w.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      data: {
        withdrawals: result.rows,
        pagination: {
          page, limit,
          total: parseInt(countRes.rows[0].count),
          pages: Math.ceil(parseInt(countRes.rows[0].count) / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
