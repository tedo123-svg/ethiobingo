const express = require('express');
const { query, withTransaction } = require('../database/db');
const { authenticate } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();

// GET /api/wallet — get current user's wallet
router.get('/', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT available_balance, locked_balance, pending_deposit,
        total_deposited, total_withdrawn, total_winnings, total_wagered, currency, is_demo
       FROM wallets WHERE user_id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Wallet not found' });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

// GET /api/wallet/transactions — paginated transaction history
router.get('/transactions', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;
    const type = req.query.type;

    let whereClause = 'WHERE user_id = $1';
    const params = [req.user.id];

    if (type) {
      params.push(type);
      whereClause += ` AND transaction_type = $${params.length}`;
    }

    const [countRes, txRes] = await Promise.all([
      query(`SELECT COUNT(*) FROM wallet_transactions ${whereClause}`, params),
      query(
        `SELECT id, transaction_type, amount, balance_before, balance_after,
          description, status, is_demo, created_at
         FROM wallet_transactions ${whereClause}
         ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
    ]);

    res.json({
      success: true,
      data: {
        transactions: txRes.rows,
        pagination: {
          page,
          limit,
          total: parseInt(countRes.rows[0].count),
          pages: Math.ceil(parseInt(countRes.rows[0].count) / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/wallet/stats — game/financial stats
router.get('/stats', authenticate, async (req, res, next) => {
  try {
    const stats = await query(
      `SELECT
        (SELECT COUNT(*) FROM game_participants WHERE user_id = $1) as games_played,
        (SELECT COUNT(*) FROM winners WHERE user_id = $1) as games_won,
        (SELECT COALESCE(SUM(prize_amount), 0) FROM winners WHERE user_id = $1) as total_prize_won,
        (SELECT COUNT(*) FROM deposits WHERE user_id = $1 AND status = 'approved') as successful_deposits,
        (SELECT COUNT(*) FROM withdrawals WHERE user_id = $1 AND status = 'completed') as successful_withdrawals`,
      [req.user.id]
    );

    res.json({ success: true, data: stats.rows[0] });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
