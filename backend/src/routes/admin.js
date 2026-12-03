const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../database/db');
const { authenticate, isAdmin, invalidateUserCache } = require('../middleware/auth');
const { resetAllUserBalances } = require('../utils/walletService');

const router = express.Router();

/**
 * Fetch per-agent deposit, withdrawal, and net cash/revenue totals.
 */
async function fetchAgentFinancials() {
  const result = await query(`
    SELECT a.id, a.agent_code, a.display_name, a.phone_number,
      a.payment_method, a.payment_account, a.operational_balance,
      a.total_processed, a.is_active, a.is_online, a.created_at,
      u.full_name, u.player_id,
      COALESCE(dep.approved_count, 0) as approved_deposits,
      COALESCE(dep.total_deposited, 0) as total_deposited,
      COALESCE(dep.total_deposited, 0) as total_approved_amount,
      COALESCE(dep.pending_count, 0) as pending_deposits,
      COALESCE(wit.completed_count, 0) as completed_withdrawals,
      COALESCE(wit.total_withdrawn, 0) as total_withdrawn,
      COALESCE(wit.pending_count, 0) as pending_withdrawals,
      (COALESCE(dep.total_deposited, 0) - COALESCE(wit.total_withdrawn, 0)) as net_revenue
    FROM agents a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN (
      SELECT agent_id,
        COUNT(*) FILTER (WHERE status = 'approved') as approved_count,
        COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0) as total_deposited,
        COUNT(*) FILTER (WHERE status IN ('pending', 'under_review')) as pending_count
      FROM deposits
      WHERE agent_id IS NOT NULL
      GROUP BY agent_id
    ) dep ON dep.agent_id = a.id
    LEFT JOIN (
      SELECT agent_id,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_count,
        COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0) as total_withdrawn,
        COUNT(*) FILTER (WHERE status IN ('pending', 'approved', 'processing')) as pending_count
      FROM withdrawals
      WHERE agent_id IS NOT NULL
      GROUP BY agent_id
    ) wit ON wit.agent_id = a.id
    ORDER BY a.created_at DESC
  `);
  return result.rows;
}

// GET /api/admin/dashboard — full platform stats
router.get('/dashboard', authenticate, isAdmin, async (req, res, next) => {
  try {
    const stats = await query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'player') as total_players,
        (SELECT COUNT(*) FROM users WHERE role = 'player' AND last_login > NOW() - INTERVAL '24 hours') as active_players_24h,
        (SELECT COUNT(*) FROM game_participants WHERE joined_at > NOW() - INTERVAL '1 hour') as players_currently_playing,
        (SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE status = 'approved') as total_deposits_etb,
        (SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE status = 'completed') as total_withdrawals_etb,
        (SELECT COALESCE(SUM(prize_amount), 0) FROM winners) as total_prizes_paid_etb,
        (SELECT COALESCE(SUM(platform_commission), 0) FROM game_sessions WHERE status = 'completed') as total_platform_revenue,
        (SELECT COUNT(*) FROM deposits WHERE status = 'pending') as pending_deposits,
        (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') as pending_withdrawals,
        (SELECT COUNT(*) FROM game_sessions WHERE status IN ('waiting','starting','active')) as active_rooms,
        (SELECT COUNT(*) FROM game_sessions WHERE status = 'completed') as completed_games,
        (SELECT COUNT(*) FROM agents WHERE is_active = true) as active_agents,
        (SELECT COUNT(*) FROM users WHERE account_status = 'suspended') as suspended_accounts
    `);

    // Recent activity
    const recentDeposits = await query(`
      SELECT d.id, d.amount, d.payment_method, d.payment_reference, d.status, d.created_at,
        u.full_name, u.player_id, a.display_name as agent_name
      FROM deposits d
      JOIN users u ON u.id = d.user_id
      LEFT JOIN agents a ON a.id = d.agent_id
      ORDER BY d.created_at DESC LIMIT 10
    `);

    const recentWithdrawals = await query(`
      SELECT w.id, w.amount, w.status, w.created_at, u.full_name, u.player_id,
        a.display_name as agent_name
      FROM withdrawals w
      JOIN users u ON u.id = w.user_id
      LEFT JOIN agents a ON a.id = w.agent_id
      ORDER BY w.created_at DESC LIMIT 10
    `);

    const recentWinners = await query(`
      SELECT win.id, win.prize_amount, win.winning_pattern, win.created_at,
        u.full_name, u.player_id, r.name as room_name
      FROM winners win
      JOIN users u ON u.id = win.user_id
      JOIN game_sessions s ON s.id = win.session_id
      JOIN bingo_rooms r ON r.id = s.room_id
      ORDER BY win.created_at DESC LIMIT 10
    `);

    const [agentFinancials, demoSettingRes] = await Promise.all([
      fetchAgentFinancials(),
      query("SELECT value FROM platform_settings WHERE key = 'demo_bots_enabled'"),
    ]);
    const demoBotsEnabled = demoSettingRes.rows.length === 0
      ? true
      : demoSettingRes.rows[0].value === 'true';

    res.json({
      success: true,
      data: {
        stats: stats.rows[0],
        recentDeposits: recentDeposits.rows,
        recentWithdrawals: recentWithdrawals.rows,
        recentWinners: recentWinners.rows,
        agentFinancials,
        demo_bots_enabled: demoBotsEnabled,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/players — paginated player list
router.get('/players', authenticate, isAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;
    const search = req.query.search;
    const status = req.query.status;

    let where = 'WHERE u.role = \'player\'';
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      where += ` AND (u.full_name ILIKE $${params.length} OR u.phone_number ILIKE $${params.length} OR u.player_id ILIKE $${params.length})`;
    }
    if (status) {
      params.push(status);
      where += ` AND u.account_status = $${params.length}`;
    }

    const countRes = await query(`SELECT COUNT(*) FROM users u ${where}`, params);
    const result = await query(
      `SELECT u.id, u.player_id, u.full_name, u.phone_number, u.email,
        u.account_status, u.is_kyc_verified, u.is_phone_verified,
        u.last_login, u.created_at,
        w.available_balance, w.total_deposited, w.total_winnings
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       ${where}
       ORDER BY u.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      data: {
        players: result.rows,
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

// PATCH /api/admin/players/:id/status — suspend/ban/activate
router.patch('/players/:id/status', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { status, reason } = req.body;
    const validStatuses = ['active', 'suspended', 'banned'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    await query(
      "UPDATE users SET account_status = $1, updated_at = NOW() WHERE id = $2 AND role = 'player'",
      [status, req.params.id]
    );
    invalidateUserCache(req.params.id);

    await query(
      "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, $2, 'user', $3, $4)",
      [req.user.id, `player_status_${status}`, req.params.id, JSON.stringify({ reason })]
    );

    res.json({ success: true, message: `Player ${status}` });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/agents — list all agents with deposit, withdrawal, and revenue breakdown
router.get('/agents', authenticate, isAdmin, async (req, res, next) => {
  try {
    const [agents, revRes] = await Promise.all([
      fetchAgentFinancials(),
      query("SELECT COALESCE(SUM(platform_commission), 0) as total_platform_revenue FROM game_sessions WHERE status = 'completed'"),
    ]);

    const totalDeposited = agents.reduce((acc, a) => acc + parseFloat(a.total_deposited || 0), 0);
    const totalWithdrawn = agents.reduce((acc, a) => acc + parseFloat(a.total_withdrawn || 0), 0);

    res.json({
      success: true,
      data: agents,
      summary: {
        total_deposited: +totalDeposited.toFixed(2),
        total_withdrawn: +totalWithdrawn.toFixed(2),
        total_net_revenue: +(totalDeposited - totalWithdrawn).toFixed(2),
        total_platform_revenue: parseFloat(revRes.rows[0]?.total_platform_revenue || 0),
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/agents — create a new payment agent
router.post('/agents', authenticate, isAdmin, async (req, res, next) => {
  try {
    const {
      full_name,
      display_name,
      phone_number,
      password,
      email,
      payment_account,
      payment_instructions,
      daily_limit,
    } = req.body;

    const cleanPhone = typeof phone_number === 'string' ? phone_number.replace(/[\s-]+/g, '').trim() : '';
    const cleanName = typeof full_name === 'string' ? full_name.trim() : '';
    const cleanDisplayName = typeof display_name === 'string' && display_name.trim() ? display_name.trim() : cleanName;
    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim() : null;
    const cleanAccount = typeof payment_account === 'string' && payment_account.trim() ? payment_account.trim() : cleanPhone;

    if (!cleanName || !cleanPhone || !password) {
      return res.status(400).json({ success: false, message: 'full_name, phone_number, and password are required' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Invalid email address' });
    }

    const parsedLimit = daily_limit !== undefined && daily_limit !== '' ? Number(daily_limit) : 50000;
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid daily limit' });
    }

    const existing = await query('SELECT id FROM users WHERE phone_number = $1', [cleanPhone]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'Phone number already registered' });
    }

    const instructions = typeof payment_instructions === 'string' && payment_instructions.trim()
      ? payment_instructions.trim()
      : `Send payment via TeleBirr to ${cleanAccount} (${cleanDisplayName}). Include your Player ID in the reference.`;

    const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS, 10) || 12);
    const userId = uuidv4();
    const agentId = uuidv4();
    const isDemo = process.env.DEMO_MODE === 'true';

    // Generate unique player_id and agent_code
    let playerId;
    for (let i = 0; i < 10; i++) {
      const candidate = `AGT${Math.floor(100000 + Math.random() * 900000)}`;
      const exists = await query('SELECT id FROM users WHERE player_id = $1', [candidate]);
      if (exists.rows.length === 0) {
        playerId = candidate;
        break;
      }
    }
    if (!playerId) throw new Error('Failed to generate unique agent player ID');

    let agentCode;
    for (let i = 0; i < 10; i++) {
      const candidate = `AGT${Math.floor(100 + Math.random() * 900)}`;
      const exists = await query('SELECT id FROM agents WHERE agent_code = $1', [candidate]);
      if (exists.rows.length === 0) {
        agentCode = candidate;
        break;
      }
    }
    if (!agentCode) throw new Error('Failed to generate unique agent code');

    let createdAgent;
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
          date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified, account_status, role)
         VALUES ($1, $2, $3, $4, $5, $6, '1990-01-01', true, true, true, 'active', 'agent')`,
        [userId, playerId, cleanName, cleanPhone, cleanEmail, passwordHash]
      );

      await client.query(
        'INSERT INTO wallets (user_id, available_balance, is_demo) VALUES ($1, 0, $2)',
        [userId, isDemo]
      );

      const agentRes = await client.query(
        `INSERT INTO agents (id, user_id, agent_code, display_name, phone_number,
          payment_instructions, payment_method, payment_account, daily_limit, is_active, is_online)
         VALUES ($1, $2, $3, $4, $5, $6, 'TeleBirr', $7, $8, true, true)
         RETURNING id, agent_code, display_name, phone_number, payment_method, payment_account, daily_limit, is_active, is_online, created_at`,
        [agentId, userId, agentCode, cleanDisplayName, cleanPhone, instructions, cleanAccount, +parsedLimit.toFixed(2)]
      );
      createdAgent = agentRes.rows[0];

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'agent_created', 'agent', $2, $3)",
        [req.user.id, agentId, JSON.stringify({ agent_code: agentCode, phone: cleanPhone, display_name: cleanDisplayName })]
      );
    });

    res.status(201).json({
      success: true,
      message: 'Agent created successfully',
      data: { ...createdAgent, full_name: cleanName, player_id: playerId },
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/agents/:id/status — activate or suspend an agent
router.patch('/agents/:id/status', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ success: false, message: 'is_active boolean is required' });
    }

    const updated = await withTransaction(async (client) => {
      const agentRes = await client.query(
        'UPDATE agents SET is_active = $1, is_online = CASE WHEN $1 = false THEN false ELSE is_online END, updated_at = NOW() WHERE id = $2 RETURNING id, user_id',
        [is_active, req.params.id]
      );
      if (agentRes.rows.length === 0) return null;

      await client.query(
        'UPDATE users SET account_status = $1, updated_at = NOW() WHERE id = $2',
        [is_active ? 'active' : 'suspended', agentRes.rows[0].user_id]
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, $2, 'agent', $3, $4)",
        [req.user.id, is_active ? 'agent_activated' : 'agent_suspended', req.params.id, JSON.stringify({ is_active })]
      );
      return agentRes.rows[0];
    });

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Agent not found' });
    }

    res.json({ success: true, message: is_active ? 'Agent activated' : 'Agent suspended' });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/deposits — paginated deposit list
router.get('/deposits', authenticate, isAdmin, async (req, res, next) => {
  try {
    const status = req.query.status;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;

    let where = '';
    const params = [];
    if (status) {
      params.push(status);
      where = `WHERE d.status = $${params.length}`;
    }

    const countRes = await query(`SELECT COUNT(*) FROM deposits d ${where}`, params);
    const result = await query(
      `SELECT d.id, d.amount, d.payment_method, d.payment_reference, d.receipt_url, d.status,
        d.rejection_reason, d.created_at, d.updated_at,
        u.full_name, u.player_id, u.phone_number,
        a.display_name as agent_name
       FROM deposits d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN agents a ON a.id = d.agent_id
       ${where}
       ORDER BY d.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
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

// GET /api/admin/games — paginated game history
router.get('/games', authenticate, isAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const offset = (page - 1) * limit;

    const countRes = await query('SELECT COUNT(*) FROM game_sessions');
    const result = await query(
      `SELECT s.id, s.session_code, s.status, s.total_players, s.total_prize_pool,
        s.platform_commission, s.winner_prize, s.numbers_called_count,
        s.started_at, s.ended_at, s.duration_seconds, s.is_demo,
        r.name as room_name, r.tier, r.entry_fee
       FROM game_sessions s
       JOIN bingo_rooms r ON r.id = s.room_id
       ORDER BY s.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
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

// GET /api/admin/audit-logs
router.get('/audit-logs', authenticate, isAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 50);
    const offset = (page - 1) * limit;

    const countRes = await query('SELECT COUNT(*) FROM audit_logs');
    const result = await query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata,
        a.ip_address, a.created_at,
        u.full_name, u.player_id, u.role
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      data: {
        logs: result.rows,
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

// GET /api/admin/settings
router.get('/settings', authenticate, isAdmin, async (req, res, next) => {
  try {
    const result = await query('SELECT key, value, description, updated_at FROM platform_settings ORDER BY key');
    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/settings/:key
router.patch('/settings/:key', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { value } = req.body;
    if (value === undefined) {
      return res.status(400).json({ success: false, message: 'value is required' });
    }

    const strVal = String(value);
    const upd = await query(
      'UPDATE platform_settings SET value = $1, updated_by = $2, updated_at = NOW() WHERE key = $3 RETURNING key',
      [strVal, req.user.id, req.params.key]
    );
    if (upd.rows.length === 0 && req.params.key === 'demo_bots_enabled') {
      await query(
        `INSERT INTO platform_settings (key, value, description, updated_by)
         VALUES ('demo_bots_enabled', $1, 'Enable 5 Bingo demo players and 200 Keno demo tickets per round', $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
        [strVal, req.user.id]
      );
    }

    if (req.params.key === 'demo_bots_enabled') {
      const enabled = strVal === 'true';
      const kenoManager = req.app.get('kenoManager');
      const gameManager = req.app.get('gameManager');
      if (kenoManager?.setDemoBotsEnabled) await kenoManager.setDemoBotsEnabled(enabled);
      if (gameManager?.setDemoBotsEnabled) await gameManager.setDemoBotsEnabled(enabled);
    }

    res.json({ success: true, message: 'Setting updated' });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/demo-bots/toggle — toggle simulated Bingo (5) & Keno (200) demo players
router.post('/demo-bots/toggle', authenticate, isAdmin, async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const strVal = enabled ? 'true' : 'false';

    await query(
      `INSERT INTO platform_settings (key, value, description, updated_by)
       VALUES ('demo_bots_enabled', $1, 'Enable 5 Bingo demo players and 200 Keno demo tickets per round', $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [strVal, req.user.id]
    );

    const kenoManager = req.app.get('kenoManager');
    const gameManager = req.app.get('gameManager');
    await Promise.all([
      kenoManager?.setDemoBotsEnabled ? kenoManager.setDemoBotsEnabled(enabled) : null,
      gameManager?.setDemoBotsEnabled ? gameManager.setDemoBotsEnabled(enabled) : null,
    ]);

    res.json({
      success: true,
      message: `Demo players ${enabled ? 'enabled' : 'disabled'}`,
      data: { demo_bots_enabled: enabled },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/reports/financial
router.get('/reports/financial', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const fromDate = from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const toDate = to || new Date().toISOString();

    const result = await query(`
      SELECT
        DATE(created_at) as date,
        SUM(CASE WHEN transaction_type = 'deposit' THEN amount ELSE 0 END) as deposits,
        SUM(CASE WHEN transaction_type = 'withdrawal' THEN amount ELSE 0 END) as withdrawals,
        SUM(CASE WHEN transaction_type = 'game_entry' THEN amount ELSE 0 END) as game_entries,
        SUM(CASE WHEN transaction_type = 'prize_win' THEN amount ELSE 0 END) as prizes_paid,
        COUNT(CASE WHEN transaction_type = 'game_entry' THEN 1 END) as game_count
      FROM wallet_transactions
      WHERE created_at BETWEEN $1 AND $2
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `, [fromDate, toDate]);

    res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/players/reset-balances
// Reset all users' wallet balances to 0 (e.g. clearing demo balances at launch)
router.post('/players/reset-balances', authenticate, isAdmin, async (req, res, next) => {
  try {
    const reason = (req.body?.reason || '').trim() || `All balances reset to 0 by admin (${req.user.player_id})`;
    const { resetCount } = await withTransaction((client) =>
      resetAllUserBalances(client, { actorId: req.user.id, reason })
    );

    res.json({
      success: true,
      message: `Reset ${resetCount} user wallet balance(s) to 0.00 ETB`,
      data: { reset_count: resetCount },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/players/:playerId/adjust-balance
// Admin manually adds or deducts balance from a player by player_id
router.post('/players/:playerId/adjust-balance', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { amount, note } = req.body;
    const { playerId } = req.params;

    if (!amount || isNaN(parseFloat(amount))) {
      return res.status(400).json({ success: false, message: 'Valid amount is required' });
    }

    const parsedAmount = parseFloat(parseFloat(amount).toFixed(2));
    if (parsedAmount === 0) {
      return res.status(400).json({ success: false, message: 'Amount cannot be zero' });
    }

    // Find user by player_id
    const userRes = await query(
      'SELECT id, full_name, player_id FROM users WHERE player_id = $1',
      [playerId.toUpperCase()]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: `Player ID ${playerId} not found` });
    }
    const targetUser = userRes.rows[0];

    const result = await withTransaction(async (client) => {
      const walletRes = await client.query(
        'SELECT id, available_balance FROM wallets WHERE user_id = $1 FOR UPDATE',
        [targetUser.id]
      );
      if (walletRes.rows.length === 0) {
        return { error: 'Wallet not found' };
      }

      const wallet = walletRes.rows[0];
      const currentBalance = parseFloat(wallet.available_balance);
      const newBalance = +(currentBalance + parsedAmount).toFixed(2);

      if (newBalance < 0) {
        return { error: `Insufficient balance. Current: ${currentBalance.toFixed(2)} ETB` };
      }

      await client.query(
        `UPDATE wallets SET available_balance = $1,
          total_deposited = CASE WHEN $2 > 0 THEN total_deposited + $2 ELSE total_deposited END,
          updated_at = NOW()
         WHERE id = $3`,
        [newBalance, parsedAmount > 0 ? parsedAmount : 0, wallet.id]
      );

      await client.query(
        `INSERT INTO wallet_transactions
          (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
           description, status, is_demo, metadata)
         VALUES ($1,$2,$3,'adjustment',$4,$5,$6,$7,'completed',false,$8)`,
        [
          uuidv4(), wallet.id, targetUser.id,
          Math.abs(parsedAmount), currentBalance, newBalance,
          note || `Manual balance adjustment by admin (${req.user.player_id})`,
          JSON.stringify({ adjusted_by: req.user.id, reason: note || 'Manual admin adjustment' }),
        ]
      );

      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'balance_adjusted', 'user', $2, $3)",
        [req.user.id, targetUser.id, JSON.stringify({ amount: parsedAmount, new_balance: newBalance, note })]
      );

      await client.query(
        "INSERT INTO notifications (user_id, title, message, type) VALUES ($1, $2, $3, $4)",
        [
          targetUser.id,
          parsedAmount > 0 ? 'Balance Added' : 'Balance Deducted',
          `${Math.abs(parsedAmount).toFixed(2)} ETB has been ${parsedAmount > 0 ? 'added to' : 'deducted from'} your wallet by admin.`,
          parsedAmount > 0 ? 'success' : 'info',
        ]
      );

      return { ok: true, newBalance, previousBalance: currentBalance };
    });

    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    res.json({
      success: true,
      message: `Balance ${parsedAmount > 0 ? 'added' : 'deducted'} successfully`,
      data: {
        player_id: targetUser.player_id,
        full_name: targetUser.full_name,
        previous_balance: result.previousBalance,
        adjustment: parsedAmount,
        new_balance: result.newBalance,
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
