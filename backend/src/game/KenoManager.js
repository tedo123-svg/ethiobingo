const { query, withTransaction } = require('../database/db');
const {
  KENO_MIN_STAKE,
  KENO_MAX_STAKE,
  KENO_MAX_WIN,
  KENO_MAX_SPOTS,
  KENO_DRAW_COUNT,
  KENO_ROUND_DURATION_SECONDS,
  KENO_PAYTABLE,
  drawKenoNumbers,
  validateKenoSelection,
  evaluateKenoTicket,
} = require('../utils/kenoEngine');
const { debitWallet, creditWallet } = require('../utils/walletService');

const DRAW_REVEAL_INTERVAL_MS = 1000;
const POST_DRAW_PAUSE_MS = 5000;
const DEMO_KENO_TICKETS_COUNT = 200;
const DEMO_KENO_STAKES = [2, 5, 10, 20, 20, 50, 50, 100, 200, 500];
const DEMO_KENO_SPOTS = [2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 8, 10];
const DEMO_PREFIXES = ['0', '5', '9', '1', '3', 'E', '7', '2'];
const DEMO_SUFFIXES = ['0', '1', '4', '7', '8', '2', '5', '9'];

function maskPlayerLabel(playerId) {
  const s = String(playerId || 'PLAYER').trim();
  if (s.length <= 2) return `${s[0] || '*'}***`;
  return `${s[0]}***${s[s.length - 1]}`;
}

function buildDemoKenoTickets(round, count = DEMO_KENO_TICKETS_COUNT) {
  if (!round) return [];
  const tickets = [];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const spots = DEMO_KENO_SPOTS[Math.floor(Math.random() * DEMO_KENO_SPOTS.length)];
    const stake = DEMO_KENO_STAKES[Math.floor(Math.random() * DEMO_KENO_STAKES.length)];
    const picked = new Set();
    while (picked.size < spots) {
      picked.add(1 + Math.floor(Math.random() * 80));
    }
    const prefix = DEMO_PREFIXES[Math.floor(Math.random() * DEMO_PREFIXES.length)];
    const suffix = DEMO_SUFFIXES[Math.floor(Math.random() * DEMO_SUFFIXES.length)];
    tickets.push({
      id: `demo-${round.round_number}-${i}`,
      round_id: round.id,
      player_label: `${prefix}***${suffix}`,
      selected_numbers: [...picked].sort((a, b) => a - b),
      spots,
      stake,
      matched_numbers: [],
      matches_count: 0,
      multiplier: 0,
      payout: 0,
      status: 'pending',
      is_demo_bot: true,
      created_at: new Date(now - i * 150).toISOString(),
    });
  }
  return tickets;
}

/**
 * KenoManager: runs continuous scheduled 1-minute live Keno rounds (1-80, pick 1-10, draw 20).
 */
class KenoManager {
  constructor(io) {
    this.io = io;
    this.currentRound = null;
    this.revealedNumbers = [];
    this.recentRoundsCache = [];
    this.leadersCache = [];
    this.liveTicketsCache = [];
    this.demoBotsEnabled = true;
    this.demoTickets = [];
    this.demoLeaders = [];
    this.countdownTimer = null;
    this.drawTimers = [];
    this.ready = this.init().catch((err) => {
      console.error('[KenoManager] Initialization failed:', err.message);
    });
  }

  async ensureTables() {
    await query(`
      CREATE TABLE IF NOT EXISTS keno_rounds (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        round_number SERIAL UNIQUE,
        status VARCHAR(20) DEFAULT 'betting' CHECK (status IN ('betting','drawing','completed','cancelled')),
        betting_ends_at TIMESTAMP NOT NULL,
        drawn_numbers INTEGER[] DEFAULT '{}',
        total_tickets INTEGER DEFAULT 0,
        total_staked DECIMAL(12,2) DEFAULT 0.00,
        total_payout DECIMAL(12,2) DEFAULT 0.00,
        is_demo BOOLEAN DEFAULT FALSE,
        started_at TIMESTAMP,
        completed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_keno_rounds_status ON keno_rounds(status);
      CREATE INDEX IF NOT EXISTS idx_keno_rounds_created ON keno_rounds(created_at);
      CREATE INDEX IF NOT EXISTS idx_keno_rounds_status_completed ON keno_rounds(status, completed_at DESC);

      CREATE TABLE IF NOT EXISTS keno_tickets (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        round_id UUID NOT NULL REFERENCES keno_rounds(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id),
        selected_numbers INTEGER[] NOT NULL,
        spots INTEGER NOT NULL CHECK (spots >= 1 AND spots <= 10),
        stake DECIMAL(12,2) NOT NULL CHECK (stake >= 2 AND stake <= 5000),
        matched_numbers INTEGER[] DEFAULT '{}',
        matches_count INTEGER DEFAULT 0,
        multiplier DECIMAL(10,2) DEFAULT 0.00,
        payout DECIMAL(12,2) DEFAULT 0.00,
        status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','won','lost','refunded')),
        wallet_transaction_id UUID REFERENCES wallet_transactions(id),
        payout_transaction_id UUID REFERENCES wallet_transactions(id),
        is_demo BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_keno_tickets_round ON keno_tickets(round_id);
      CREATE INDEX IF NOT EXISTS idx_keno_tickets_user ON keno_tickets(user_id);
      CREATE INDEX IF NOT EXISTS idx_keno_tickets_created ON keno_tickets(created_at);
      CREATE INDEX IF NOT EXISTS idx_keno_tickets_user_created ON keno_tickets(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_keno_tickets_won_payout ON keno_tickets(payout DESC, created_at DESC) WHERE status = 'won' AND payout > 0;
      CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created ON wallet_transactions(user_id, created_at DESC);

      DO $$
      DECLARE
        r RECORD;
      BEGIN
        FOR r IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'keno_tickets'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) ~ 'stake'
            AND pg_get_constraintdef(oid) !~ 'stake\\s*>=\\s*\\(?2\\b'
        LOOP
          EXECUTE format('ALTER TABLE keno_tickets DROP CONSTRAINT %I', r.conname);
        END LOOP;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'keno_tickets'::regclass
            AND conname = 'keno_tickets_stake_check'
        ) THEN
          ALTER TABLE keno_tickets
            ADD CONSTRAINT keno_tickets_stake_check CHECK (stake >= 2 AND stake <= 5000);
        END IF;
      END $$;
    `);
  }

  async refreshStaticCaches() {
    const [recentRes, leadersRes] = await Promise.all([
      query(
        `SELECT id, round_number, drawn_numbers, total_tickets, total_staked, total_payout, completed_at
         FROM keno_rounds
         WHERE status = 'completed'
         ORDER BY completed_at DESC
         LIMIT 5`
      ),
      query(
        `SELECT t.id, t.spots, t.stake, t.matches_count, t.multiplier, t.payout, t.created_at,
          u.player_id, r.round_number
         FROM keno_tickets t
         JOIN users u ON u.id = t.user_id
         JOIN keno_rounds r ON r.id = t.round_id
         WHERE t.status = 'won' AND t.payout > 0
         ORDER BY t.payout DESC, t.created_at DESC
         LIMIT 15`
      ),
    ]);

    this.recentRoundsCache = recentRes.rows;
    this.leadersCache = leadersRes.rows.map((t) => ({
      id: t.id,
      player_label: maskPlayerLabel(t.player_id),
      round_number: t.round_number,
      spots: t.spots,
      matches_count: t.matches_count,
      multiplier: parseFloat(t.multiplier || 0),
      stake: parseFloat(t.stake || 0),
      payout: parseFloat(t.payout || 0),
      created_at: t.created_at,
    }));
  }

  async loadDemoBotSetting() {
    try {
      await query(
        `INSERT INTO platform_settings (key, value, description)
         VALUES ('demo_bots_enabled', 'true', 'Enable 5 Bingo demo players and 200 Keno demo tickets per round')
         ON CONFLICT (key) DO NOTHING`
      );
      const res = await query("SELECT value FROM platform_settings WHERE key = 'demo_bots_enabled'");
      this.demoBotsEnabled = res.rows.length === 0 ? true : res.rows[0].value === 'true';
    } catch {
      this.demoBotsEnabled = true;
    }
  }

  async setDemoBotsEnabled(enabled) {
    await this.ready;
    this.demoBotsEnabled = Boolean(enabled);
    if (!this.demoBotsEnabled) {
      this.demoTickets = [];
      this.demoLeaders = [];
    } else if (this.currentRound?.status === 'betting' && this.demoTickets.length === 0) {
      this.demoTickets = buildDemoKenoTickets(this.currentRound);
    }
    this.io.to('keno').emit('keno:round_stats', {
      round: this.formatRoundSummary(this.currentRound),
      liveTickets: this.getCombinedLiveTickets(),
    });
  }

  getCombinedLiveTickets() {
    if (!this.demoBotsEnabled || this.demoTickets.length === 0) {
      return this.liveTicketsCache;
    }
    const realIds = new Set(this.liveTicketsCache.map((t) => t.id));
    const remaining = Math.max(0, 25 - this.liveTicketsCache.length);
    return [...this.liveTicketsCache, ...this.demoTickets.slice(0, remaining)].filter(
      (t, idx, arr) => idx < 25 && (realIds.has(t.id) || t.is_demo_bot)
    );
  }

  getCombinedLeaders() {
    if (!this.demoBotsEnabled || this.demoLeaders.length === 0) {
      return this.leadersCache;
    }
    return [...this.leadersCache, ...this.demoLeaders]
      .sort((a, b) => b.payout - a.payout || new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 15);
  }

  async init() {
    await this.ensureTables();
    await this.loadDemoBotSetting();
    await this.recoverInterruptedRounds();
    await this.pruneOldHistory();
    await this.refreshStaticCaches();
    await this.startOrResumeRound();
  }

  /**
   * Keep drawn_numbers only for the latest 5 consecutive completed Keno rounds,
   * and remove older empty rounds (0 tickets) so storage does not grow unbounded.
   */
  async pruneOldHistory() {
    try {
      await query(`
        UPDATE keno_rounds
        SET drawn_numbers = '{}'
        WHERE status IN ('completed', 'cancelled')
          AND COALESCE(array_length(drawn_numbers, 1), 0) > 0
          AND id NOT IN (
            SELECT id FROM keno_rounds
            WHERE status = 'completed'
            ORDER BY completed_at DESC NULLS LAST, created_at DESC
            LIMIT 5
          )
      `);
      await query(`
        DELETE FROM keno_rounds
        WHERE status IN ('completed', 'cancelled')
          AND COALESCE(total_tickets, 0) = 0
          AND id NOT IN (
            SELECT id FROM keno_rounds
            WHERE status = 'completed'
            ORDER BY completed_at DESC NULLS LAST, created_at DESC
            LIMIT 5
          )
      `);
    } catch (err) {
      console.warn('[KenoManager] History prune skipped:', err.message);
    }
  }

  async recoverInterruptedRounds() {
    const stale = await query(
      `SELECT id, round_number, status, is_demo
       FROM keno_rounds
       WHERE status = 'drawing' OR (status = 'betting' AND betting_ends_at <= NOW())`
    );

    for (const r of stale.rows) {
      await withTransaction(async (client) => {
        const locked = await client.query(
          "SELECT id, status, is_demo FROM keno_rounds WHERE id = $1 AND status IN ('betting','drawing') FOR UPDATE",
          [r.id]
        );
        if (locked.rows.length === 0) return;

        const tickets = await client.query(
          "SELECT id, user_id, stake, is_demo FROM keno_tickets WHERE round_id = $1 AND status = 'pending' FOR UPDATE",
          [r.id]
        );

        for (const t of tickets.rows) {
          await creditWallet(client, {
            userId: t.user_id,
            amount: parseFloat(t.stake),
            type: 'refund',
            referenceId: t.id,
            referenceType: 'keno_ticket',
            description: `Keno Round #${r.round_number} cancelled (server restart refund)`,
            isDemo: t.is_demo,
          });
          await client.query(
            "UPDATE keno_tickets SET status = 'refunded' WHERE id = $1",
            [t.id]
          );
        }

        await client.query(
          "UPDATE keno_rounds SET status = 'cancelled', completed_at = NOW(), updated_at = NOW() WHERE id = $1",
          [r.id]
        );
      });
    }
  }

  clearTimers() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    for (const t of this.drawTimers) clearTimeout(t);
    this.drawTimers = [];
  }

  getRemainingSeconds(round = this.currentRound) {
    if (!round || round.status !== 'betting' || !round.betting_ends_at) return 0;
    const ms = new Date(round.betting_ends_at).getTime() - Date.now();
    return Math.max(0, Math.ceil(ms / 1000));
  }

  async startOrResumeRound() {
    this.clearTimers();
    this.revealedNumbers = [];

    const existing = await query(
      "SELECT * FROM keno_rounds WHERE status = 'betting' AND betting_ends_at > NOW() ORDER BY created_at DESC LIMIT 1"
    );

    if (existing.rows.length > 0) {
      this.currentRound = existing.rows[0];
      const liveTicketsRes = await query(
        `SELECT t.id, t.round_id, t.selected_numbers, t.spots, t.stake, t.matched_numbers,
          t.matches_count, t.multiplier, t.payout, t.status, t.created_at, u.player_id
         FROM keno_tickets t
         JOIN users u ON u.id = t.user_id
         WHERE t.round_id = $1
         ORDER BY t.created_at DESC
         LIMIT 25`,
        [this.currentRound.id]
      );
      this.liveTicketsCache = liveTicketsRes.rows.map((t) => ({
        id: t.id,
        round_id: t.round_id,
        player_label: maskPlayerLabel(t.player_id),
        selected_numbers: t.selected_numbers,
        spots: t.spots,
        stake: parseFloat(t.stake || 0),
        matched_numbers: t.matched_numbers || [],
        matches_count: t.matches_count || 0,
        multiplier: parseFloat(t.multiplier || 0),
        payout: parseFloat(t.payout || 0),
        status: t.status,
        created_at: t.created_at,
      }));
    } else {
      const isDemo = process.env.DEMO_MODE === 'true';
      const created = await query(
        `INSERT INTO keno_rounds (status, betting_ends_at, is_demo)
         VALUES ('betting', NOW() + ($1 || ' seconds')::interval, $2)
         RETURNING *`,
        [KENO_ROUND_DURATION_SECONDS, isDemo]
      );
      this.currentRound = created.rows[0];
      this.liveTicketsCache = [];
    }

    this.demoTickets = this.demoBotsEnabled ? buildDemoKenoTickets(this.currentRound) : [];

    this.io.to('keno').emit('keno:new_round', {
      round: this.formatRoundSummary(this.currentRound),
      remainingSeconds: this.getRemainingSeconds(this.currentRound),
      liveTickets: this.getCombinedLiveTickets(),
    });

    this.countdownTimer = setInterval(() => {
      const remaining = this.getRemainingSeconds(this.currentRound);
      this.io.to('keno').emit('keno:countdown', {
        roundId: this.currentRound.id,
        roundNumber: this.currentRound.round_number,
        remainingSeconds: remaining,
      });
      if (remaining <= 0) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.runDraw(this.currentRound.id).catch((err) => {
          console.error('[KenoManager] Draw error:', err.message);
          setTimeout(() => this.startOrResumeRound().catch(() => {}), 3000);
        });
      }
    }, 1000);
  }

  async runDraw(roundId) {
    const updatedRound = await withTransaction(async (client) => {
      const lockRes = await client.query(
        `UPDATE keno_rounds
         SET status = 'drawing',
             started_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND status = 'betting'
         RETURNING *`,
        [roundId]
      );
      if (lockRes.rows.length === 0) return null;

      const ticketsRes = await client.query(
        "SELECT selected_numbers FROM keno_tickets WHERE round_id = $1 AND status = 'pending'",
        [roundId]
      );
      const pickedNumbers = ticketsRes.rows.flatMap((row) => row.selected_numbers || []);
      const drawnNumbers = drawKenoNumbers(pickedNumbers);

      const res = await client.query(
        `UPDATE keno_rounds
         SET drawn_numbers = $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [drawnNumbers, roundId]
      );
      return res.rows[0] || null;
    });

    if (!updatedRound) {
      await this.startOrResumeRound();
      return;
    }

    const drawnNumbers = updatedRound.drawn_numbers || [];

    this.currentRound = updatedRound;
    this.revealedNumbers = [];

    this.io.to('keno').emit('keno:drawing_started', {
      roundId: updatedRound.id,
      roundNumber: updatedRound.round_number,
      totalTickets: parseInt(updatedRound.total_tickets || 0, 10) + (this.demoBotsEnabled ? this.demoTickets.length : 0),
      totalStaked: parseFloat(updatedRound.total_staked || 0),
    });

    const revealNext = (idx) => {
      const timer = setTimeout(() => {
        const num = drawnNumbers[idx];
        this.revealedNumbers = [...this.revealedNumbers, num];
        this.io.to('keno').emit('keno:ball_drawn', {
          roundId: updatedRound.id,
          roundNumber: updatedRound.round_number,
          number: num,
          index: idx + 1,
          total: KENO_DRAW_COUNT,
          drawnNumbers: this.revealedNumbers,
        });

        if (idx + 1 < drawnNumbers.length) {
          revealNext(idx + 1);
        } else {
          const settleTimer = setTimeout(() => {
            this.settleRound(updatedRound.id, drawnNumbers).catch((err) => {
              console.error('[KenoManager] Settle error:', err.message);
            });
          }, 800);
          this.drawTimers.push(settleTimer);
        }
      }, DRAW_REVEAL_INTERVAL_MS);
      this.drawTimers.push(timer);
    };

    if (drawnNumbers.length > 0) {
      revealNext(0);
    }
  }

  async settleRound(roundId, drawnNumbers) {
    const settledByUser = new Map();
    const balanceByUser = new Map();
    let finalRound = null;

    try {
      await withTransaction(async (client) => {
        const roundRes = await client.query(
          "SELECT * FROM keno_rounds WHERE id = $1 AND status = 'drawing' FOR UPDATE",
          [roundId]
        );
        if (roundRes.rows.length === 0) return;
        const round = roundRes.rows[0];

        const ticketsRes = await client.query(
          "SELECT * FROM keno_tickets WHERE round_id = $1 AND status = 'pending' FOR UPDATE",
          [roundId]
        );

        let totalPayout = 0;

        for (const ticket of ticketsRes.rows) {
          const evalRes = evaluateKenoTicket(ticket.selected_numbers, drawnNumbers, ticket.stake);
          const ticketStatus = evalRes.payout > 0 ? 'won' : 'lost';
          let payoutTxId = null;

          if (evalRes.payout > 0) {
            totalPayout = +(totalPayout + evalRes.payout).toFixed(2);
            const creditRes = await creditWallet(client, {
              userId: ticket.user_id,
              amount: evalRes.payout,
              type: 'prize_win',
              referenceId: ticket.id,
              referenceType: 'keno_ticket',
              description: `Keno Round #${round.round_number} win (${evalRes.matchesCount}/${ticket.spots} · ${evalRes.multiplier}x)`,
              isDemo: ticket.is_demo,
            });
            payoutTxId = creditRes.transactionId;
            balanceByUser.set(ticket.user_id, creditRes.balanceAfter);

            await client.query(
              "INSERT INTO notifications (user_id, title, message, type) VALUES ($1, $2, $3, 'success')",
              [
                ticket.user_id,
                `Keno Win! +${evalRes.payout.toFixed(2)} ETB`.slice(0, 200),
                `Round #${round.round_number}: Matched ${evalRes.matchesCount} of ${ticket.spots} (${evalRes.multiplier}x).`,
              ]
            );
          }

          const updatedTicket = await client.query(
            `UPDATE keno_tickets
             SET matched_numbers = $1,
                 matches_count = $2,
                 multiplier = $3,
                 payout = $4,
                 status = $5,
                 payout_transaction_id = $6
             WHERE id = $7
             RETURNING *`,
            [
              evalRes.matchedNumbers,
              evalRes.matchesCount,
              evalRes.multiplier,
              evalRes.payout,
              ticketStatus,
              payoutTxId,
              ticket.id,
            ]
          );

          const list = settledByUser.get(ticket.user_id) || [];
          list.push({
            ...updatedTicket.rows[0],
            round_number: round.round_number,
            drawn_numbers: drawnNumbers,
          });
          settledByUser.set(ticket.user_id, list);
        }

        const doneRes = await client.query(
          `UPDATE keno_rounds
           SET status = 'completed',
               total_payout = $1,
               completed_at = NOW(),
               updated_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [totalPayout, roundId]
        );
        finalRound = doneRes.rows[0];
      });

      if (finalRound) {
        this.currentRound = finalRound;
        const roundTicketsRes = await query(
          `SELECT t.id, t.round_id, t.selected_numbers, t.spots, t.stake, t.matched_numbers,
            t.matches_count, t.multiplier, t.payout, t.status, t.created_at, u.player_id
           FROM keno_tickets t
           JOIN users u ON u.id = t.user_id
           WHERE t.round_id = $1
           ORDER BY t.created_at DESC
           LIMIT 25`,
          [roundId]
        );
        const liveTickets = roundTicketsRes.rows.map((t) => ({
          id: t.id,
          round_id: t.round_id,
          player_label: maskPlayerLabel(t.player_id),
          selected_numbers: t.selected_numbers,
          spots: t.spots,
          stake: parseFloat(t.stake || 0),
          matched_numbers: t.matched_numbers || [],
          matches_count: t.matches_count || 0,
          multiplier: parseFloat(t.multiplier || 0),
          payout: parseFloat(t.payout || 0),
          status: t.status,
          created_at: t.created_at,
        }));
        this.liveTicketsCache = liveTickets;

        if (this.demoBotsEnabled && this.demoTickets.length > 0) {
          const settledDemo = this.demoTickets.map((dt) => {
            const evalRes = evaluateKenoTicket(dt.selected_numbers, drawnNumbers, dt.stake);
            return {
              ...dt,
              matched_numbers: evalRes.matchedNumbers,
              matches_count: evalRes.matchesCount,
              multiplier: evalRes.multiplier,
              payout: evalRes.payout,
              status: evalRes.payout > 0 ? 'won' : 'lost',
            };
          });
          settledDemo.sort((a, b) => b.payout - a.payout);
          this.demoTickets = settledDemo;

          const topDemoWins = settledDemo
            .filter((d) => d.payout > 0)
            .slice(0, 6)
            .map((d) => ({
              id: d.id,
              player_label: d.player_label,
              round_number: finalRound.round_number,
              spots: d.spots,
              matches_count: d.matches_count,
              multiplier: d.multiplier,
              stake: d.stake,
              payout: d.payout,
              created_at: d.created_at,
            }));
          if (topDemoWins.length > 0) {
            this.demoLeaders = [...topDemoWins, ...this.demoLeaders]
              .sort((a, b) => b.payout - a.payout)
              .slice(0, 10);
          }
        }

        const combinedLiveTickets = this.getCombinedLiveTickets();
        const combinedLeaders = this.getCombinedLeaders();

        await this.pruneOldHistory();
        await this.refreshStaticCaches();

        this.io.to('keno').emit('keno:round_completed', {
          round: {
            ...this.formatRoundSummary(finalRound),
            drawn_numbers: drawnNumbers,
          },
          liveTickets: combinedLiveTickets,
          recentRounds: this.recentRoundsCache,
          leaders: combinedLeaders,
        });

        for (const [uid, tickets] of settledByUser.entries()) {
          const totalWon = tickets.reduce((sum, t) => sum + parseFloat(t.payout || 0), 0);
          this.io.to(`user:${uid}`).emit('keno:tickets_settled', {
            roundId,
            roundNumber: finalRound.round_number,
            totalWon,
            balanceAfter: balanceByUser.has(uid) ? balanceByUser.get(uid) : null,
            tickets,
          });
        }
      }
    } finally {
      const nextTimer = setTimeout(() => {
        this.startOrResumeRound().catch((err) => {
          console.error('[KenoManager] Next round error:', err.message);
        });
      }, POST_DRAW_PAUSE_MS);
      this.drawTimers.push(nextTimer);
    }
  }

  formatRoundSummary(round) {
    if (!round) return null;
    const isCurrent = this.currentRound && round.id === this.currentRound.id;
    const demoCount = isCurrent && this.demoBotsEnabled ? this.demoTickets.length : 0;
    return {
      id: round.id,
      round_number: round.round_number,
      status: round.status,
      betting_ends_at: round.betting_ends_at,
      total_tickets: parseInt(round.total_tickets || 0, 10) + demoCount,
      total_staked: parseFloat(round.total_staked || 0),
      total_payout: parseFloat(round.total_payout || 0),
      completed_at: round.completed_at,
    };
  }

  async resolveActiveUser(userId, cachedUser) {
    let user = cachedUser;
    if (!user || user.self_exclusion_until === undefined) {
      const userRes = await query(
        'SELECT id, player_id, role, account_status, self_excluded, self_exclusion_until FROM users WHERE id = $1',
        [userId]
      );
      user = userRes.rows[0];
    }
    if (!user || user.account_status !== 'active') {
      const err = new Error('Your account is not active.');
      err.statusCode = 403;
      throw err;
    }
    if (['admin', 'superadmin'].includes(user.role)) {
      const err = new Error('Administrators cannot place Keno bets.');
      err.statusCode = 403;
      throw err;
    }
    if (user.self_excluded && (!user.self_exclusion_until || new Date(user.self_exclusion_until) > new Date())) {
      const err = new Error('Your account is currently self-excluded.');
      err.statusCode = 403;
      throw err;
    }
    return user;
  }

  async placeBet(userId, { numbers, stake, user: cachedUser }) {
    const result = await this.placeBetBatch(userId, {
      tickets: [{ numbers, stake }],
      user: cachedUser,
    });
    return {
      ticket: result.tickets[0],
      round: result.round,
      balanceAfter: result.balanceAfter,
    };
  }

  async placeBetBatch(userId, { tickets: rawTickets, user: cachedUser }) {
    await this.ready;

    if (!Array.isArray(rawTickets) || rawTickets.length < 1 || rawTickets.length > 20) {
      const err = new Error('Place between 1 and 20 tickets per batch.');
      err.statusCode = 400;
      throw err;
    }

    const user = await this.resolveActiveUser(userId, cachedUser);

    const validatedTickets = rawTickets.map((item) => {
      const parsedStake = Number(item?.stake);
      if (!Number.isFinite(parsedStake) || parsedStake < KENO_MIN_STAKE || parsedStake > KENO_MAX_STAKE) {
        const err = new Error(`Stake must be between ${KENO_MIN_STAKE} and ${KENO_MAX_STAKE} ETB.`);
        err.statusCode = 400;
        throw err;
      }
      return {
        cleanStake: +parsedStake.toFixed(2),
        selectedNumbers: validateKenoSelection(item?.numbers),
      };
    });

    const totalStake = +validatedTickets.reduce((sum, item) => sum + item.cleanStake, 0).toFixed(2);
    const activeRound = this.currentRound;
    if (!activeRound || activeRound.status !== 'betting') {
      const err = new Error('Betting is closed while the draw is in progress. Please wait for the next round.');
      err.statusCode = 409;
      throw err;
    }

    const desc = validatedTickets.length === 1
      ? `Keno Round #${activeRound.round_number} (${validatedTickets[0].selectedNumbers.length} spots)`
      : `Keno Round #${activeRound.round_number} (${validatedTickets.length} tickets)`;

    const { tickets, round, balanceAfter } = await withTransaction(async (client) => {
      const debit = await debitWallet(client, {
        userId,
        amount: totalStake,
        type: 'game_entry',
        referenceId: activeRound.id,
        referenceType: 'keno_round',
        description: desc,
        isDemo: activeRound.is_demo,
      });

      const values = [];
      const placeholders = validatedTickets.map((item, idx) => {
        const base = idx * 7;
        values.push(
          activeRound.id,
          userId,
          item.selectedNumbers,
          item.selectedNumbers.length,
          item.cleanStake,
          debit.transactionId,
          activeRound.is_demo
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`;
      });

      const ticketsRes = await client.query(
        `INSERT INTO keno_tickets
          (round_id, user_id, selected_numbers, spots, stake, wallet_transaction_id, is_demo)
         VALUES ${placeholders.join(', ')}
         RETURNING *`,
        values
      );

      const updatedRoundRes = await client.query(
        `UPDATE keno_rounds
         SET total_tickets = total_tickets + $1,
             total_staked = total_staked + $2::numeric,
             updated_at = NOW()
         WHERE id = $3 AND status = 'betting' AND betting_ends_at > NOW()
         RETURNING *`,
        [validatedTickets.length, totalStake, activeRound.id]
      );

      if (updatedRoundRes.rows.length === 0) {
        const err = new Error('Betting is closed while the draw is in progress. Please wait for the next round.');
        err.statusCode = 409;
        throw err;
      }

      return {
        tickets: ticketsRes.rows,
        round: updatedRoundRes.rows[0],
        balanceAfter: debit.balanceAfter,
      };
    });

    this.currentRound = round;
    const playerLabel = maskPlayerLabel(user.player_id);
    const formattedTickets = tickets.map((ticket) => ({
      id: ticket.id,
      round_id: ticket.round_id,
      player_label: playerLabel,
      selected_numbers: ticket.selected_numbers,
      spots: ticket.spots,
      stake: parseFloat(ticket.stake || 0),
      matched_numbers: [],
      matches_count: 0,
      multiplier: 0,
      payout: 0,
      status: ticket.status,
      created_at: ticket.created_at,
    }));

    const insertedIds = new Set(formattedTickets.map((t) => t.id));
    this.liveTicketsCache = [
      ...formattedTickets.slice().reverse(),
      ...this.liveTicketsCache.filter((t) => !insertedIds.has(t.id)),
    ].slice(0, 25);

    this.io.to('keno').emit('keno:round_stats', {
      round: this.formatRoundSummary(round),
      latestTicket: formattedTickets[formattedTickets.length - 1],
      latestTickets: formattedTickets.slice().reverse(),
    });

    return { tickets, round: this.formatRoundSummary(round), balanceAfter };
  }

  async getPublicState(userId) {
    await this.ready;

    const ticketsRes = userId
      ? await query(
          `SELECT t.*, r.round_number, r.status AS round_status, r.drawn_numbers
           FROM keno_tickets t
           JOIN keno_rounds r ON r.id = t.round_id
           WHERE t.user_id = $1
           ORDER BY t.created_at DESC
           LIMIT 25`,
          [userId]
        )
      : { rows: [] };

    return {
      currentRound: this.formatRoundSummary(this.currentRound),
      remainingSeconds: this.getRemainingSeconds(this.currentRound),
      revealedNumbers: this.currentRound?.status === 'drawing' || this.currentRound?.status === 'completed'
        ? this.revealedNumbers
        : [],
      recentRounds: this.recentRoundsCache,
      myTickets: ticketsRes.rows,
      liveTickets: this.getCombinedLiveTickets(),
      leaders: this.getCombinedLeaders(),
      paytable: KENO_PAYTABLE,
      limits: {
        minStake: KENO_MIN_STAKE,
        maxStake: KENO_MAX_STAKE,
        maxWin: KENO_MAX_WIN,
        maxSpots: KENO_MAX_SPOTS,
        drawCount: KENO_DRAW_COUNT,
        roundSeconds: KENO_ROUND_DURATION_SECONDS,
      },
    };
  }
}

module.exports = KenoManager;
