const express = require('express');
const { query } = require('../database/db');
const { authenticate, invalidateUserCache } = require('../middleware/auth');

const router = express.Router();

const WINNERS_CACHE_TTL_MS = 45 * 1000;
let topWinnersCache = { data: null, expiresAt: 0 };

function maskPlayerId(playerId) {
  const s = String(playerId || 'PLAYER').trim();
  if (s.length <= 2) return `${s[0] || '*'}***`;
  return `${s[0]}***${s.slice(-2)}`;
}

async function fetchTopWinners(intervalSql) {
  try {
    const res = await query(
      `SELECT * FROM (
         (SELECT w.id, 'Bingo' as game_type, r.name as game_name, '/rooms' as route,
            u.player_id, w.prize_amount as amount, w.created_at
          FROM winners w
          JOIN users u ON u.id = w.user_id
          JOIN game_sessions s ON s.id = w.session_id
          JOIN bingo_rooms r ON r.id = s.room_id
          WHERE w.created_at >= NOW() - ${intervalSql}
          ORDER BY w.prize_amount DESC, w.created_at DESC
          LIMIT 8)
         UNION ALL
         (SELECT t.id, 'Keno' as game_type, 'FastKeno' as game_name, '/keno' as route,
            u.player_id, t.payout as amount, t.created_at
          FROM keno_tickets t
          JOIN users u ON u.id = t.user_id
          WHERE t.status = 'won' AND t.payout > 0 AND t.created_at >= NOW() - ${intervalSql}
          ORDER BY t.payout DESC, t.created_at DESC
          LIMIT 8)
       ) combined
       ORDER BY amount DESC, created_at DESC
       LIMIT 8`
    );
    return res.rows.map((row) => ({
      id: row.id,
      game_type: row.game_type,
      game_name: row.game_name,
      route: row.route,
      player_label: maskPlayerId(row.player_id),
      amount: parseFloat(row.amount || 0),
      created_at: row.created_at,
    }));
  } catch {
    const fallback = await query(
      `SELECT w.id, 'Bingo' as game_type, r.name as game_name, '/rooms' as route,
        u.player_id, w.prize_amount as amount, w.created_at
       FROM winners w
       JOIN users u ON u.id = w.user_id
       JOIN game_sessions s ON s.id = w.session_id
       JOIN bingo_rooms r ON r.id = s.room_id
       ORDER BY w.prize_amount DESC, w.created_at DESC
       LIMIT 8`
    );
    return fallback.rows.map((row) => ({
      id: row.id,
      game_type: row.game_type,
      game_name: row.game_name,
      route: row.route,
      player_label: maskPlayerId(row.player_id),
      amount: parseFloat(row.amount || 0),
      created_at: row.created_at,
    }));
  }
}

// GET /api/profile/dashboard — aggregated player dashboard payload (single request)
router.get('/dashboard', authenticate, async (req, res, next) => {
  try {
    const kenoManager = req.app.get('kenoManager');

    const [walletRes, statsRes, gamesRes, txRes, roomsRes] = await Promise.all([
      query(
        `SELECT available_balance, locked_balance, pending_deposit,
          total_deposited, total_withdrawn, total_winnings, total_wagered, currency, is_demo
         FROM wallets WHERE user_id = $1`,
        [req.user.id]
      ),
      query(
        `SELECT
          (SELECT COUNT(*) FROM game_participants WHERE user_id = $1) as games_played,
          (SELECT COUNT(*) FROM winners WHERE user_id = $1) as games_won,
          (SELECT COALESCE(SUM(prize_amount), 0) FROM winners WHERE user_id = $1) as total_prize_won`,
        [req.user.id]
      ),
      query(
        `SELECT p.id, p.entry_fee_paid, p.is_winner, p.prize_won, p.joined_at,
          s.total_players, s.numbers_called_count, r.name as room_name
         FROM game_participants p
         JOIN game_sessions s ON s.id = p.session_id
         JOIN bingo_rooms r ON r.id = s.room_id
         WHERE p.user_id = $1
         ORDER BY p.joined_at DESC LIMIT 5`,
        [req.user.id]
      ),
      query(
        `SELECT id, transaction_type, amount, created_at
         FROM wallet_transactions
         WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 5`,
        [req.user.id]
      ),
      query(
        `SELECT r.id, r.name, r.tier, r.entry_fee, r.min_players, r.max_players,
          r.number_call_interval_seconds, r.platform_commission_percent,
          r.prize_distribution_percent, r.display_color, r.description,
          s.id as active_session_id, s.status as session_status,
          s.total_players, s.total_prize_pool,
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
      ),
    ]);

    let keno = null;
    if (kenoManager) {
      await kenoManager.ready;
      keno = {
        currentRound: kenoManager.formatRoundSummary(kenoManager.currentRound),
        remainingSeconds: kenoManager.getRemainingSeconds(kenoManager.currentRound),
      };
    }

    let winners = topWinnersCache.data;
    if (!winners || topWinnersCache.expiresAt <= Date.now()) {
      const [dailyWinners, monthlyWinners] = await Promise.all([
        fetchTopWinners("INTERVAL '24 hours'"),
        fetchTopWinners("INTERVAL '30 days'"),
      ]);
      winners = { daily: dailyWinners, monthly: monthlyWinners };
      topWinnersCache = { data: winners, expiresAt: Date.now() + WINNERS_CACHE_TTL_MS };
    }

    res.json({
      success: true,
      data: {
        wallet: walletRes.rows[0] || null,
        stats: statsRes.rows[0] || null,
        recentGames: gamesRes.rows,
        recentTx: txRes.rows,
        rooms: roomsRes.rows,
        keno,
        topWinners: winners,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/profile/game-history
router.get('/game-history', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 10);
    const offset = (page - 1) * limit;

    const [countRes, result] = await Promise.all([
      query('SELECT COUNT(*) FROM game_participants WHERE user_id = $1', [req.user.id]),
      query(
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
      ),
    ]);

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
    invalidateUserCache(req.user.id);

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
    invalidateUserCache(req.user.id);

    res.json({ success: true, message: `Self-exclusion active for ${days} days` });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
