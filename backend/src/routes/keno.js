const express = require('express');
const { query } = require('../database/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/keno/state — live Keno round, countdown, paytable, recent draws, and player tickets
router.get('/state', authenticate, async (req, res, next) => {
  try {
    const kenoManager = req.app.get('kenoManager');
    if (!kenoManager) {
      return res.status(503).json({ success: false, message: 'Keno engine not ready' });
    }
    const state = await kenoManager.getPublicState(req.user.id);
    res.json({ success: true, data: state });
  } catch (error) {
    next(error);
  }
});

// POST /api/keno/bet — place a single Keno ticket on the active betting round
router.post('/bet', authenticate, async (req, res, next) => {
  try {
    const kenoManager = req.app.get('kenoManager');
    if (!kenoManager) {
      return res.status(503).json({ success: false, message: 'Keno engine not ready' });
    }
    const { numbers, stake } = req.body;
    const result = await kenoManager.placeBet(req.user.id, { numbers, stake, user: req.user });
    res.status(201).json({
      success: true,
      message: `Ticket placed on Round #${result.round.round_number}`,
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    if (error.message?.startsWith('Insufficient balance') || error.message?.startsWith('Select between') || error.message?.includes('numbers')) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
});

// POST /api/keno/bet-batch — place multiple Keno tickets atomically in one transaction
router.post('/bet-batch', authenticate, async (req, res, next) => {
  try {
    const kenoManager = req.app.get('kenoManager');
    if (!kenoManager) {
      return res.status(503).json({ success: false, message: 'Keno engine not ready' });
    }
    const { tickets } = req.body;
    const result = await kenoManager.placeBetBatch(req.user.id, { tickets, user: req.user });
    res.status(201).json({
      success: true,
      message: `${result.tickets.length} ticket(s) placed on Round #${result.round.round_number}`,
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    if (error.message?.startsWith('Insufficient balance') || error.message?.startsWith('Select between') || error.message?.includes('numbers')) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
});

// GET /api/keno/tickets — paginated Keno ticket history for current user
router.get('/tickets', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, parseInt(req.query.limit, 10) || 20);
    const offset = (page - 1) * limit;

    const [countRes, rowsRes] = await Promise.all([
      query('SELECT COUNT(*) FROM keno_tickets WHERE user_id = $1', [req.user.id]),
      query(
        `SELECT t.*, r.round_number, r.status AS round_status, r.drawn_numbers
         FROM keno_tickets t
         JOIN keno_rounds r ON r.id = t.round_id
         WHERE t.user_id = $1
         ORDER BY t.created_at DESC
         LIMIT $2 OFFSET $3`,
        [req.user.id, limit, offset]
      ),
    ]);

    const total = parseInt(countRes.rows[0].count, 10);
    res.json({
      success: true,
      data: {
        tickets: rowsRes.rows,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
