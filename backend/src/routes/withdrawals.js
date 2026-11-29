const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../database/db');
const { authenticate, isAdmin } = require('../middleware/auth');

const router = express.Router();

// POST /api/withdrawals — request a withdrawal
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { amount, payment_method, payment_account, account_name } = req.body;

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
        `INSERT INTO withdrawals (id, idempotency_key, user_id, amount, payment_method,
          payment_account, account_name, status, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
        [withdrawalId, uuidv4(), req.user.id, cleanAmount, 'TeleBirr',
         String(payment_account).trim(), account_name ? String(account_name).trim() : null,
         process.env.DEMO_MODE === 'true']
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'withdrawal_requested', 'withdrawal', $2)",
        [req.user.id, withdrawalId]
      );

      return { ok: true };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ success: false, message: result.errorMessage });
    }

    res.status(201).json({
      success: true,
      message: 'Withdrawal request submitted. Pending admin approval.',
      data: { withdrawal_id: withdrawalId, status: 'pending' },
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
      `SELECT id, amount, payment_method, payment_account, status, rejection_reason,
        transaction_reference, created_at, updated_at
       FROM withdrawals WHERE user_id = $1
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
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

// PATCH /api/withdrawals/:id/process — admin approves/rejects/completes
router.patch('/:id/process', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { action, transaction_reference, rejection_reason } = req.body;

    if (!['approve', 'reject', 'complete'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action' });
    }

    const outcome = await withTransaction(async (client) => {
      const wRes = await client.query(
        "SELECT * FROM withdrawals WHERE id = $1 AND status NOT IN ('completed','rejected','cancelled') FOR UPDATE",
        [req.params.id]
      );
      if (wRes.rows.length === 0) {
        return { status: 404, message: 'Withdrawal not found or already processed' };
      }

      const withdrawal = wRes.rows[0];
      const amount = parseFloat(withdrawal.amount);

      if (action === 'approve') {
        if (withdrawal.status !== 'pending') {
          return { status: 400, message: `Cannot approve withdrawal in '${withdrawal.status}' state` };
        }
        await client.query(
          "UPDATE withdrawals SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW() WHERE id = $2",
          [req.user.id, withdrawal.id]
        );
        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'withdrawal_approved', 'withdrawal', $2)",
          [req.user.id, withdrawal.id]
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
            `Withdrawal completed via ${withdrawal.payment_method}`,
            withdrawal.is_demo,
            JSON.stringify({ settled_from_locked: amount }),
          ]
        );

        await client.query(
          `UPDATE withdrawals SET status = 'completed', processed_by = $1, processed_at = NOW(),
           transaction_reference = $2, wallet_transaction_id = $3, updated_at = NOW()
           WHERE id = $4`,
          [req.user.id, transaction_reference || null, txRes.rows[0].id, withdrawal.id]
        );

        await client.query(
          "INSERT INTO notifications (user_id, title, message, type) VALUES ($1, 'Withdrawal Completed', $2, 'success')",
          [withdrawal.user_id, `Your withdrawal of ${amount} ETB has been processed.`]
        );

        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'withdrawal_completed', 'withdrawal', $2)",
          [req.user.id, withdrawal.id]
        );

        return { message: 'Withdrawal completed' };
      }

      // reject
      await client.query(
        "UPDATE withdrawals SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(), rejection_reason = $2, updated_at = NOW() WHERE id = $3",
        [req.user.id, rejection_reason || 'Rejected', withdrawal.id]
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
        [withdrawal.user_id, `Your withdrawal of ${amount} ETB was rejected.`]
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'withdrawal_rejected', 'withdrawal', $2)",
        [req.user.id, withdrawal.id]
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
        w.status, w.created_at, w.updated_at, w.transaction_reference,
        u.full_name, u.phone_number, u.player_id
       FROM withdrawals w
       JOIN users u ON u.id = w.user_id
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
