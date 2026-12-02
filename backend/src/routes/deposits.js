const express = require('express');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { query, withTransaction } = require('../database/db');
const { authenticate, isAgent, isAdmin } = require('../middleware/auth');
const { creditWallet } = require('../utils/walletService');

const router = express.Router();

// ── File upload setup (JPG / PDF receipts only) ──────────────────────────
const uploadDir = path.join(__dirname, '../../uploads/receipts');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    const allowedExt = ['.jpg', '.jpeg', '.pdf'];
    const allowedMime = ['image/jpeg', 'image/pjpeg', 'application/pdf'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowedExt.includes(ext) && allowedMime.includes(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('Only JPG/JPEG and PDF files are allowed');
    err.name = 'ValidationError';
    cb(err);
  },
});

function detectReceiptType(buffer) {
  if (!buffer || buffer.length < 5) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.slice(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  return null;
}

// GET /api/deposits/agents — list active payment agents
router.get('/agents', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.id, a.agent_code, a.display_name, a.phone_number,
        a.payment_instructions, a.payment_method, a.payment_account, a.is_online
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

// GET /api/deposits/random-agent — returns one randomly assigned active agent
router.get('/random-agent', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.id, a.agent_code, a.display_name, a.phone_number,
        a.payment_instructions, a.payment_method, a.payment_account, a.is_online
       FROM agents a
       JOIN users u ON u.id = a.user_id
       WHERE a.is_active = true AND u.account_status = 'active'
       ORDER BY (a.user_id <> $1) DESC, a.is_online DESC, RANDOM()
       LIMIT 1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'No active agents available' });
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

// POST /api/deposits — create a deposit request (with optional JPG/PDF receipt file)
router.post('/', authenticate, upload.single('receipt'), async (req, res, next) => {
  let savedFilePath = null;
  try {
    const { agent_id, amount, payment_method, payment_reference } = req.body;

    if (!agent_id || amount === undefined || amount === null) {
      return res.status(400).json({ success: false, message: 'agent_id and amount are required' });
    }
    const normalizedMethod = payment_method ? String(payment_method).trim() : 'TeleBirr';
    if (normalizedMethod.toLowerCase() !== 'telebirr') {
      return res.status(400).json({ success: false, message: 'Only TeleBirr is supported for deposits' });
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid deposit amount' });
    }
    const cleanAmount = +parsedAmount.toFixed(2);

    const settingsRes = await query(
      "SELECT key, value FROM platform_settings WHERE key IN ('min_deposit_etb', 'max_deposit_etb')"
    );
    const settingsMap = Object.fromEntries(settingsRes.rows.map(r => [r.key, parseFloat(r.value)]));
    const minDeposit = settingsMap.min_deposit_etb || parseFloat(process.env.MIN_DEPOSIT_ETB) || 20;
    const maxDeposit = settingsMap.max_deposit_etb || parseFloat(process.env.MAX_DEPOSIT_ETB) || 50000;

    if (cleanAmount < minDeposit || cleanAmount > maxDeposit) {
      return res.status(400).json({
        success: false,
        message: `Deposit amount must be between ${minDeposit} and ${maxDeposit} ETB`,
      });
    }

    // Verify agent exists
    const agentRes = await query(
      `SELECT a.id, a.is_active
       FROM agents a
       JOIN users u ON u.id = a.user_id
       WHERE a.id = $1 AND a.is_active = true AND u.account_status = 'active'`,
      [agent_id]
    );
    if (agentRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Agent not found or inactive' });
    }

    // Check for pending deposits
    const pending = await query(
      "SELECT COUNT(*) FROM deposits WHERE user_id = $1 AND status IN ('pending','under_review')",
      [req.user.id]
    );
    if (parseInt(pending.rows[0].count) >= 3) {
      return res.status(429).json({ success: false, message: 'You have too many pending deposits. Please wait for them to be reviewed.' });
    }

    // Validate magic bytes & write receipt file if provided
    let receiptUrl = null;
    if (req.file) {
      const detectedType = detectReceiptType(req.file.buffer);
      if (!detectedType) {
        return res.status(400).json({
          success: false,
          message: 'Invalid receipt file content. Only valid JPG or PDF files are accepted.',
        });
      }
      const filename = `receipt-${uuidv4()}.${detectedType}`;
      savedFilePath = path.join(uploadDir, filename);
      await fs.promises.writeFile(savedFilePath, req.file.buffer);
      receiptUrl = `/uploads/receipts/${filename}`;
    }

    const depositId = uuidv4();
    const idempotencyKey = uuidv4();
    const isDemo = process.env.DEMO_MODE === 'true';

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO deposits (id, idempotency_key, user_id, agent_id, amount, payment_method,
          payment_reference, receipt_url, status, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)`,
        [depositId, idempotencyKey, req.user.id, agent_id, cleanAmount,
         'TeleBirr',
         payment_reference ? String(payment_reference).trim() : null,
         receiptUrl,
         isDemo]
      );

      await client.query(
        'UPDATE wallets SET pending_deposit = pending_deposit + $1, updated_at = NOW() WHERE user_id = $2',
        [cleanAmount, req.user.id]
      );

      await client.query(
        `INSERT INTO notifications (user_id, title, message, type, metadata)
         SELECT a.user_id, 'New Deposit Request', $1, 'info', $2
         FROM agents a WHERE a.id = $3`,
        [
          `New deposit for ${cleanAmount} ETB from ${req.user.player_id}${receiptUrl ? ' (receipt attached)' : ''}`,
          JSON.stringify({ deposit_id: depositId, amount: cleanAmount, has_receipt: !!receiptUrl }),
          agent_id,
        ]
      );
    });

    res.status(201).json({
      success: true,
      message: 'Deposit request submitted. Waiting for agent review.',
      data: { deposit_id: depositId, status: 'pending', receipt_url: receiptUrl, receipt_uploaded: !!receiptUrl },
    });
  } catch (error) {
    // Clean up uploaded file on error
    if (savedFilePath) {
      fs.promises.unlink(savedFilePath).catch(() => {});
    }
    next(error);
  }
});

// GET /api/deposits — user's deposit history
router.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 10);
    const offset = (page - 1) * limit;

    const countRes = await query('SELECT COUNT(*) FROM deposits WHERE user_id = $1', [req.user.id]);

    const result = await query(
      `SELECT d.id, d.amount, d.payment_method, d.payment_reference, d.receipt_url,
        d.status, d.rejection_reason, d.created_at, d.updated_at,
        a.display_name as agent_name
       FROM deposits d
       LEFT JOIN agents a ON a.id = d.agent_id
       WHERE d.user_id = $1
       ORDER BY d.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );

    res.json({
      success: true,
      data: {
        deposits: result.rows,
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

// GET /api/deposits/agent/pending — deposits assigned to this agent (or all for admin)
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
        `SELECT d.id, d.amount, d.payment_method, d.payment_reference,
          d.receipt_url, d.status, d.created_at,
          u.full_name as player_name, u.phone_number as player_phone, u.player_id
         FROM deposits d
         JOIN users u ON u.id = d.user_id
         WHERE d.agent_id = $1 AND d.status IN ('pending','under_review')
         ORDER BY d.created_at ASC`,
        [agentRes.rows[0].id]
      );
    } else {
      result = await query(
        `SELECT d.id, d.amount, d.payment_method, d.payment_reference,
          d.receipt_url, d.status, d.created_at,
          u.full_name as player_name, u.phone_number as player_phone, u.player_id,
          a.display_name as agent_name
         FROM deposits d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN agents a ON a.id = d.agent_id
         WHERE d.status IN ('pending','under_review')
         ORDER BY d.created_at ASC`
      );
    }

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// GET /api/deposits/agent/stats — stats for the agent panel
router.get('/agent/stats', authenticate, isAgent, async (req, res, next) => {
  try {
    const agentRes = await query('SELECT id, total_processed FROM agents WHERE user_id = $1', [req.user.id]);
    const isAdminUser = ['admin', 'superadmin'].includes(req.user.role);

    if (agentRes.rows.length === 0 && !isAdminUser) {
      return res.status(403).json({ success: false, message: 'Not an authorized agent' });
    }

    if (agentRes.rows.length > 0) {
      const agent = agentRes.rows[0];
      const todayRes = await query(
        `SELECT COUNT(*) as approved_today
         FROM deposits
         WHERE agent_id = $1 AND status = 'approved' AND reviewed_at >= DATE_TRUNC('day', NOW())`,
        [agent.id]
      );
      return res.json({
        success: true,
        data: {
          approved_today: parseInt(todayRes.rows[0].approved_today),
          total_processed: parseFloat(agent.total_processed || 0),
        },
      });
    }

    const adminStatsRes = await query(
      `SELECT
        (SELECT COUNT(*) FROM deposits WHERE status = 'approved' AND reviewed_at >= DATE_TRUNC('day', NOW())) as approved_today,
        (SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE status = 'approved') as total_processed`
    );
    res.json({
      success: true,
      data: {
        approved_today: parseInt(adminStatsRes.rows[0].approved_today),
        total_processed: parseFloat(adminStatsRes.rows[0].total_processed || 0),
      },
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/deposits/:id/review — agent reviews deposit
router.patch('/:id/review', authenticate, isAgent, async (req, res, next) => {
  try {
    const { action, rejection_reason } = req.body; // action: 'approve' | 'reject'
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Action must be approve or reject' });
    }

    const agentRes = await query('SELECT id FROM agents WHERE user_id = $1', [req.user.id]);
    const isAdminUser = ['admin', 'superadmin'].includes(req.user.role);

    if (agentRes.rows.length === 0 && !isAdminUser) {
      return res.status(403).json({ success: false, message: 'Not an authorized agent' });
    }
    const agentId = agentRes.rows[0]?.id || null;

    const outcome = await withTransaction(async (client) => {
      const depositRes = agentId && !isAdminUser
        ? await client.query(
            "SELECT * FROM deposits WHERE id = $1 AND agent_id = $2 AND status IN ('pending','under_review') FOR UPDATE",
            [req.params.id, agentId]
          )
        : await client.query(
            "SELECT * FROM deposits WHERE id = $1 AND status IN ('pending','under_review') FOR UPDATE",
            [req.params.id]
          );

      if (depositRes.rows.length === 0) {
        return { notFound: true };
      }

      const deposit = depositRes.rows[0];
      const effectiveAgentId = agentId || deposit.agent_id;

      if (action === 'approve') {
        // Credit player wallet
        const tx = await creditWallet(client, {
          userId: deposit.user_id,
          amount: parseFloat(deposit.amount),
          type: 'deposit',
          referenceId: deposit.id,
          referenceType: 'deposit',
          description: `Deposit approved by ${isAdminUser && !agentId ? 'admin' : `agent ${effectiveAgentId}`}`,
          isDemo: deposit.is_demo,
        });

        // Update deposit record
        await client.query(
          `UPDATE deposits SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(),
           wallet_transaction_id = $2, updated_at = NOW()
           WHERE id = $3`,
          [req.user.id, tx.transactionId, deposit.id]
        );

        // Clear pending deposit
        await client.query(
          'UPDATE wallets SET pending_deposit = GREATEST(0, pending_deposit - $1), updated_at = NOW() WHERE user_id = $2',
          [deposit.amount, deposit.user_id]
        );

        // Update agent stats
        if (effectiveAgentId) {
          await client.query(
            'UPDATE agents SET total_processed = total_processed + $1, operational_balance = operational_balance + $1, updated_at = NOW() WHERE id = $2',
            [deposit.amount, effectiveAgentId]
          );
        }

        // Notify player
        await client.query(
          "INSERT INTO notifications (user_id, title, message, type, metadata) VALUES ($1, $2, $3, 'success', $4)",
          [
            deposit.user_id,
            'Deposit Approved',
            `Your deposit of ${deposit.amount} ETB has been approved and credited to your wallet.`,
            JSON.stringify({ deposit_id: deposit.id }),
          ]
        );

        // Audit
        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'deposit_approved', 'deposit', $2)",
          [req.user.id, deposit.id]
        );

        return { approved: true };
      } else {
        await client.query(
          `UPDATE deposits SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
           rejection_reason = $2, updated_at = NOW()
           WHERE id = $3`,
          [req.user.id, rejection_reason || 'Rejected by agent', deposit.id]
        );

        await client.query(
          'UPDATE wallets SET pending_deposit = GREATEST(0, pending_deposit - $1), updated_at = NOW() WHERE user_id = $2',
          [deposit.amount, deposit.user_id]
        );

        await client.query(
          "INSERT INTO notifications (user_id, title, message, type, metadata) VALUES ($1, $2, $3, 'error', $4)",
          [
            deposit.user_id,
            'Deposit Rejected',
            `Your deposit of ${deposit.amount} ETB was rejected. Reason: ${rejection_reason || 'Please contact support'}`,
            JSON.stringify({ deposit_id: deposit.id }),
          ]
        );

        await client.query(
          "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'deposit_rejected', 'deposit', $2)",
          [req.user.id, deposit.id]
        );

        return { approved: false };
      }
    });

    if (outcome.notFound) {
      return res.status(404).json({ success: false, message: 'Deposit not found or already processed' });
    }

    res.json({
      success: true,
      message: outcome.approved ? 'Deposit approved and wallet credited' : 'Deposit rejected',
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
