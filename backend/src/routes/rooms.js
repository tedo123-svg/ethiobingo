const express = require('express');
const { query } = require('../database/db');
const { authenticate, isAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/rooms — list all active bingo rooms with live session info
router.get('/', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT r.id, r.name, r.tier, r.entry_fee, r.min_players, r.max_players,
        r.number_call_interval_seconds, r.platform_commission_percent,
        r.prize_distribution_percent, r.winning_patterns, r.display_color,
        r.description, r.is_demo,
        -- Active session info
        s.id as active_session_id,
        s.status as session_status,
        s.total_players,
        s.total_prize_pool,
        COALESCE(s.total_players, 0) as current_players
       FROM bingo_rooms r
       LEFT JOIN game_sessions s ON (
         s.room_id = r.id AND s.status IN ('waiting','starting','active')
         AND s.id = (
           SELECT id FROM game_sessions WHERE room_id = r.id AND status IN ('waiting','starting','active')
           ORDER BY created_at DESC LIMIT 1
         )
       )
       WHERE r.is_active = true
       ORDER BY r.entry_fee ASC`
    );

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// GET /api/rooms/my-active — get the player's current active/waiting game session (for reload/reconnect)
router.get('/my-active', authenticate, async (req, res, next) => {
  try {
    // Get all cards for the player in their active session
    const result = await query(
      `SELECT s.id as session_id, s.room_id, s.status, s.total_players, s.total_prize_pool,
        s.winner_prize, s.called_numbers, s.current_number,
        r.name as room_name, r.entry_fee, r.tier,
        gp.card_number, gp.auto_mark,
        bc.card_numbers as card, bc.id as card_id
       FROM game_participants gp
       JOIN game_sessions s ON s.id = gp.session_id
       JOIN bingo_rooms r ON r.id = s.room_id
       JOIN bingo_cards bc ON bc.id = gp.card_id
       WHERE gp.user_id = $1 AND s.status IN ('waiting','starting','active')
       ORDER BY gp.joined_at ASC`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.json({ success: true, data: null });
    }

    const firstRow = result.rows[0];
    const allCards = result.rows.map(r => ({ card: r.card, card_number: r.card_number, card_id: r.card_id }));

    res.json({
      success: true,
      data: {
        ...firstRow,
        cards: allCards,
      }
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/rooms/:id — single room detail
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT r.*, s.id as active_session_id, s.status as session_status, s.total_players
       FROM bingo_rooms r
       LEFT JOIN game_sessions s ON (
         s.room_id = r.id AND s.status IN ('waiting','starting','active')
         AND s.id = (
           SELECT id FROM game_sessions WHERE room_id = r.id AND status IN ('waiting','starting','active')
           ORDER BY created_at DESC LIMIT 1
         )
       )
       WHERE r.id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Room not found' });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

// GET /api/rooms/:id/taken-cards — card numbers already taken in the joinable session
router.get('/:id/taken-cards', authenticate, async (req, res, next) => {
  try {
    const sessionRes = await query(
      `SELECT id FROM game_sessions
       WHERE room_id = $1 AND status IN ('waiting','starting')
       ORDER BY created_at DESC LIMIT 1`,
      [req.params.id]
    );

    if (sessionRes.rows.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const result = await query(
      `SELECT card_number
       FROM game_participants
       WHERE session_id = $1 AND card_number IS NOT NULL`,
      [sessionRes.rows[0].id]
    );
    const taken = result.rows.map(r => r.card_number);
    res.json({ success: true, data: taken });
  } catch (error) {
    next(error);
  }
});

// GET /api/rooms/:id/history — recent completed games
router.get('/:id/history', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT s.id, s.session_code, s.total_players, s.total_prize_pool, s.winner_prize,
        s.numbers_called_count, s.started_at, s.ended_at, s.duration_seconds,
        w.id as winner_id,
        u.player_id as winner_player_id, u.full_name as winner_name,
        w.winning_pattern, w.prize_amount
       FROM game_sessions s
       LEFT JOIN winners w ON w.session_id = s.id
       LEFT JOIN users u ON u.id = w.user_id
       WHERE s.room_id = $1 AND s.status = 'completed'
       ORDER BY s.ended_at DESC LIMIT 20`,
      [req.params.id]
    );

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// ADMIN: PATCH /api/rooms/:id — update room config
router.patch('/:id', authenticate, isAdmin, async (req, res, next) => {
  try {
    const {
      min_players, max_players, number_call_interval_seconds,
      platform_commission_percent, prize_distribution_percent, is_active
    } = req.body;

    await query(
      `UPDATE bingo_rooms SET
        min_players = COALESCE($1, min_players),
        max_players = COALESCE($2, max_players),
        number_call_interval_seconds = COALESCE($3, number_call_interval_seconds),
        platform_commission_percent = COALESCE($4, platform_commission_percent),
        prize_distribution_percent = COALESCE($5, prize_distribution_percent),
        is_active = COALESCE($6, is_active),
        updated_at = NOW()
       WHERE id = $7`,
      [min_players, max_players, number_call_interval_seconds,
       platform_commission_percent, prize_distribution_percent, is_active, req.params.id]
    );

    res.json({ success: true, message: 'Room updated' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
