const express = require('express');
const { query } = require('../database/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/profile/game-history
router.get('/game-history', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 10);
    const offset = (page - 1) * limit;

    const countRes = await query(
      'SELECT COUNT(*) FROM game_participants WHERE user_id = $1',
      [req.user.id]
    );

    const result = await query(
      `SELECT p.id, p.entry_fee_paid, p.is_winner, p.prize_won, p.joined_at,
        p.card_number,
        s.session_code, s.status, s.total_players, s.total_prize_pool,
        s.started_at, s.ended_at, s.numbers_called_count,
        s.called_numbers,
        r.name as room_name, r.tier,
        bc.card_numbers as card,
        w.winning_pattern
       FROM game_participants p
       JOIN game_sessions s ON s.id = p.session_id
       JOIN bingo_rooms r ON r.id = s.room_id
       LEFT JOIN bingo_cards bc ON bc.participant_id = p.id
       LEFT JOIN winners w ON w.session_id = s.id AND w.user_id = p.user_id
       WHERE p.user_id = $1
       ORDER BY p.joined_at DESC LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );

    res.json({
      success: true,
      data: {
        games: result.rows,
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

// GET /api/profile/notifications
router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, title, message, type, is_read, metadata, created_at
       FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 30`,
      [req.user.id]
    );

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/profile/notifications/read
router.patch('/notifications/read', authenticate, async (req, res, next) => {
  try {
    await query(
      'UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false',
      [req.user.id]
    );
    res.json({ success: true, message: 'Notifications marked as read' });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/profile/notifications/:id — delete a single notification
router.delete('/notifications/:id', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      'DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    res.json({ success: true, message: 'Notification deleted' });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/profile/notifications — delete all notifications for current user
router.delete('/notifications', authenticate, async (req, res, next) => {
  try {
    await query('DELETE FROM notifications WHERE user_id = $1', [req.user.id]);
    res.json({ success: true, message: 'All notifications cleared' });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/profile/update
router.patch('/update', authenticate, async (req, res, next) => {
  try {
    const { email, avatar_url } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim() : null;

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Invalid email address' });
    }

    await query(
      'UPDATE users SET email = COALESCE($1, email), avatar_url = COALESCE($2, avatar_url), updated_at = NOW() WHERE id = $3',
      [cleanEmail || null, avatar_url || null, req.user.id]
    );

    res.json({ success: true, message: 'Profile updated' });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/profile/self-exclude
router.patch('/self-exclude', authenticate, async (req, res, next) => {
  try {
    const days = parseInt(req.body.days, 10);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      return res.status(400).json({ success: false, message: 'days must be between 1 and 3650' });
    }

    const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await query(
      'UPDATE users SET self_excluded = true, self_exclusion_until = $1 WHERE id = $2',
      [until, req.user.id]
    );

    res.json({ success: true, message: `Self-exclusion active for ${days} days` });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
