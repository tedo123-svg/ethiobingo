const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../database/db');
const { generateBingoCard, generateCallingOrder, validateWin } = require('../utils/bingoEngine');
const { debitWallet, creditWallet } = require('../utils/walletService');

const DEMO_BINGO_BOTS = [
  { playerId: 'EB900001', fullName: 'Dawit Mekonnen', phoneNumber: '+251900000001', email: 'demobot1@ethiobingo.local' },
  { playerId: 'EB900002', fullName: 'Selamawit Tadesse', phoneNumber: '+251900000002', email: 'demobot2@ethiobingo.local' },
  { playerId: 'EB900003', fullName: 'Bereket Abebe', phoneNumber: '+251900000003', email: 'demobot3@ethiobingo.local' },
  { playerId: 'EB900004', fullName: 'Hanna Girma', phoneNumber: '+251900000004', email: 'demobot4@ethiobingo.local' },
  { playerId: 'EB900005', fullName: 'Yonas Kebede', phoneNumber: '+251900000005', email: 'demobot5@ethiobingo.local' },
];
const DEMO_BOT_PASSWORD_HASH = '$2b$10$demobotdisabledaccountnopasswordhash000000000000000000';
const DEMO_BINGO_BOT_COUNT = 5;

/**
 * GameManager: manages all in-memory game sessions.
 */
class GameManager {
  constructor(io) {
    this.io = io;
    // Map sessionId → { session, room, ticker, remaining, callingOrder, callingInterval, winnerDeclared }
    this.activeSessions = new Map();
    this.demoBotsEnabled = true;
    this.botUsers = [];
    this.botUserIds = new Set();
    this.botReSeedTimers = new Map();
    // Recover stuck sessions and initialize demo players
    this.ready = this.init().catch((err) => {
      console.error('Failed to initialize GameManager:', err.message);
    });
  }

  async init() {
    await this.loadDemoBotsSetting();
    await this.ensureDemoBots();
    await this.recoverStuckSessions();
    if (this.demoBotsEnabled) {
      await this.seedWaitingBotsForAllRooms();
    }
  }

  async loadDemoBotsSetting() {
    try {
      const res = await query("SELECT value FROM platform_settings WHERE key = 'demo_bots_enabled'");
      if (res.rows.length > 0) {
        this.demoBotsEnabled = String(res.rows[0].value).toLowerCase() !== 'false';
      } else {
        await query(
          `INSERT INTO platform_settings (key, value, description)
           VALUES ('demo_bots_enabled', 'true', 'Show 5 demo players in Bingo rooms and 200 demo tickets per Keno draw')
           ON CONFLICT (key) DO NOTHING`
        );
        this.demoBotsEnabled = true;
      }
    } catch (err) {
      console.warn('[GameManager] Failed to load demo_bots_enabled setting:', err.message);
      this.demoBotsEnabled = true;
    }
  }

  async ensureDemoBots() {
    if (this.botUsers.length >= DEMO_BINGO_BOT_COUNT) {
      return this.botUsers;
    }

    const resolvedBots = [];
    await withTransaction(async (client) => {
      for (const profile of DEMO_BINGO_BOTS) {
        const userRes = await client.query(
          'SELECT id, player_id, full_name FROM users WHERE email = $1 OR player_id = $2 OR phone_number = $3 LIMIT 1',
          [profile.email, profile.playerId, profile.phoneNumber]
        );

        let botRow = userRes.rows[0];
        if (!botRow) {
          const inserted = await client.query(
            `INSERT INTO users (
              player_id, full_name, phone_number, email, password_hash, date_of_birth,
              is_age_verified, is_phone_verified, account_status, role
            ) VALUES ($1, $2, $3, $4, $5, '1995-01-01', true, true, 'active', 'player')
            RETURNING id, player_id, full_name`,
            [profile.playerId, profile.fullName, profile.phoneNumber, profile.email, DEMO_BOT_PASSWORD_HASH]
          );
          botRow = inserted.rows[0];
        }

        await client.query(
          `INSERT INTO wallets (user_id, available_balance, is_demo)
           VALUES ($1, 0, true)
           ON CONFLICT (user_id) DO NOTHING`,
          [botRow.id]
        );

        resolvedBots.push(botRow);
      }
    });

    this.botUsers = resolvedBots;
    this.botUserIds = new Set(resolvedBots.map((b) => b.id));
    return this.botUsers;
  }

  async setDemoBotsEnabled(enabled) {
    this.demoBotsEnabled = Boolean(enabled);
    await this.ready.catch(() => {});

    if (this.demoBotsEnabled) {
      await this.ensureDemoBots();
      await this.seedWaitingBotsForAllRooms();
    } else {
      await this.clearWaitingDemoBots();
    }
    return this.demoBotsEnabled;
  }

  scheduleRoomBotReseed(roomId, delayMs = 4000) {
    if (!this.demoBotsEnabled || !roomId) return;
    if (this.botReSeedTimers.has(roomId)) {
      clearTimeout(this.botReSeedTimers.get(roomId));
    }
    const timer = setTimeout(() => {
      this.botReSeedTimers.delete(roomId);
      if (!this.demoBotsEnabled) return;
      this.seedWaitingBotsForRoom(roomId).catch((err) => {
        console.error(`[GameManager] Failed to re-seed demo bots for room ${roomId}:`, err.message);
      });
    }, delayMs);
    this.botReSeedTimers.set(roomId, timer);
  }

  async seedWaitingBotsForAllRooms() {
    if (!this.demoBotsEnabled) return;
    await this.ensureDemoBots();
    const roomsRes = await query('SELECT * FROM bingo_rooms WHERE is_active = true');
    for (const room of roomsRes.rows) {
      await this.seedWaitingBotsForRoom(room).catch((err) => {
        console.error(`[GameManager] Bot seed failed for room ${room.id}:`, err.message);
      });
    }
  }

  async seedBotsIntoSession(client, session, room) {
    if (!this.demoBotsEnabled || this.botUsers.length === 0) return session;
    if (!session || session.status !== 'waiting') return session;

    const existingParts = await client.query(
      'SELECT user_id, card_number FROM game_participants WHERE session_id = $1',
      [session.id]
    );

    const existingUserIds = new Set(existingParts.rows.map((p) => p.user_id));
    const takenCards = new Set(
      existingParts.rows.map((p) => parseInt(p.card_number, 10)).filter((n) => Number.isInteger(n))
    );

    const availableCards = [];
    for (let c = 1; c <= 200; c++) {
      if (!takenCards.has(c)) availableCards.push(c);
    }
    for (let i = availableCards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [availableCards[i], availableCards[j]] = [availableCards[j], availableCards[i]];
    }

    let botsAlreadyInSession = existingParts.rows.filter((p) => this.botUserIds.has(p.user_id)).length;
    let addedCount = 0;

    for (const bot of this.botUsers) {
      if (botsAlreadyInSession >= DEMO_BINGO_BOT_COUNT) break;
      if (existingUserIds.has(bot.id)) continue;
      if (session.total_players + addedCount >= room.max_players) break;
      if (availableCards.length === 0) break;

      const cardNum = availableCards.pop();
      const card = generateBingoCard(cardNum);
      const participantId = uuidv4();
      const cardId = uuidv4();

      await client.query(
        `INSERT INTO game_participants (id, session_id, user_id, card_id, entry_fee_paid, wallet_transaction_id, auto_mark, is_demo, card_number)
         VALUES ($1, $2, $3, $4, $5, NULL, true, true, $6)`,
        [participantId, session.id, bot.id, cardId, room.entry_fee, cardNum]
      );

      await client.query(
        `INSERT INTO bingo_cards (id, session_id, user_id, participant_id, card_numbers)
         VALUES ($1, $2, $3, $4, $5)`,
        [cardId, session.id, bot.id, participantId, JSON.stringify(card)]
      );

      existingUserIds.add(bot.id);
      botsAlreadyInSession++;
      addedCount++;
    }

    if (addedCount === 0) return session;

    const commissionPct = parseFloat(room.platform_commission_percent ?? 15);
    const newTotal = session.total_players + addedCount;
    const newPrizePool = +(parseFloat(session.total_prize_pool) + parseFloat(room.entry_fee) * addedCount).toFixed(2);
    const commission = +(newPrizePool * commissionPct / 100).toFixed(2);
    const winnerPrize = +(newPrizePool - commission).toFixed(2);

    const updated = await client.query(
      `UPDATE game_sessions SET
        total_players = $1,
        total_prize_pool = $2,
        platform_commission = $3,
        winner_prize = $4,
        updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [newTotal, newPrizePool, commission, winnerPrize, session.id]
    );
    return updated.rows[0];
  }

  async seedWaitingBotsForRoom(roomOrId) {
    if (!this.demoBotsEnabled) return null;
    await this.ensureDemoBots();

    let room = roomOrId;
    if (typeof roomOrId === 'string') {
      const roomRes = await query('SELECT * FROM bingo_rooms WHERE id = $1 AND is_active = true', [roomOrId]);
      room = roomRes.rows[0];
    }
    if (!room) return null;

    let updatedSession = null;
    await withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [room.id]);

      const activeCheck = await client.query(
        "SELECT * FROM game_sessions WHERE room_id = $1 AND status IN ('waiting','starting','active') ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
        [room.id]
      );

      let session = activeCheck.rows[0];
      if (session && session.status !== 'waiting') {
        return;
      }

      if (!session) {
        const sessionId = uuidv4();
        const sessionCode = `${room.tier.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
        const created = await client.query(
          `INSERT INTO game_sessions (id, room_id, session_code, status, total_players, total_prize_pool,
            platform_commission, winner_prize, called_numbers, is_demo)
           VALUES ($1, $2, $3, 'waiting', 0, 0, 0, 0, '{}', $4)
           RETURNING *`,
          [sessionId, room.id, sessionCode, process.env.DEMO_MODE === 'true']
        );
        session = created.rows[0];
      }

      updatedSession = await this.seedBotsIntoSession(client, session, room);
    });

    return updatedSession;
  }

  async clearWaitingDemoBots() {
    for (const timer of this.botReSeedTimers.values()) {
      clearTimeout(timer);
    }
    this.botReSeedTimers.clear();

    if (this.botUserIds.size === 0) return;
    const botIds = Array.from(this.botUserIds);
    const affectedUpdates = [];

    await withTransaction(async (client) => {
      const waitingRes = await client.query(
        `SELECT gs.*, br.entry_fee, br.platform_commission_percent
         FROM game_sessions gs
         JOIN bingo_rooms br ON br.id = gs.room_id
         WHERE gs.status = 'waiting'
           AND EXISTS (
             SELECT 1 FROM game_participants gp
             WHERE gp.session_id = gs.id AND gp.user_id = ANY($1::uuid[])
           )
         FOR UPDATE OF gs`,
        [botIds]
      );

      for (const session of waitingRes.rows) {
        await client.query(
          'DELETE FROM bingo_cards WHERE session_id = $1 AND user_id = ANY($2::uuid[])',
          [session.id, botIds]
        );
        await client.query(
          'DELETE FROM game_participants WHERE session_id = $1 AND user_id = ANY($2::uuid[])',
          [session.id, botIds]
        );

        const remainingRes = await client.query(
          'SELECT COUNT(*)::int AS cnt, COALESCE(SUM(entry_fee_paid), 0)::numeric AS pool FROM game_participants WHERE session_id = $1',
          [session.id]
        );
        const remainingCount = remainingRes.rows[0]?.cnt || 0;
        const remainingPool = +parseFloat(remainingRes.rows[0]?.pool || 0).toFixed(2);

        if (remainingCount === 0) {
          await client.query('DELETE FROM game_sessions WHERE id = $1', [session.id]);
        } else {
          const commissionPct = parseFloat(session.platform_commission_percent ?? 15);
          const commission = +(remainingPool * commissionPct / 100).toFixed(2);
          const winnerPrize = +(remainingPool - commission).toFixed(2);

          await client.query(
            `UPDATE game_sessions
             SET total_players = $1, total_prize_pool = $2, platform_commission = $3, winner_prize = $4, updated_at = NOW()
             WHERE id = $5`,
            [remainingCount, remainingPool, commission, winnerPrize, session.id]
          );
          affectedUpdates.push({
            sessionId: session.id,
            total_players: remainingCount,
            prize_pool: remainingPool,
            winner_prize: winnerPrize,
          });
        }
      }
    });

    for (const upd of affectedUpdates) {
      this.io.to(`session:${upd.sessionId}`).emit('room_update', {
        total_players: upd.total_players,
        prize_pool: upd.prize_pool,
        winner_prize: upd.winner_prize,
      });
    }
  }

  /**
   * Cancel and refund any 'starting' or 'active' sessions left orphaned in DB after a server restart.
   */
  async recoverStuckSessions() {
    const stuck = await query(
      "SELECT id, session_code, is_demo FROM game_sessions WHERE status IN ('starting', 'active')"
    );
    for (const s of stuck.rows) {
      await withTransaction(async (client) => {
        const locked = await client.query(
          "SELECT id, is_demo FROM game_sessions WHERE id = $1 AND status IN ('starting','active') FOR UPDATE",
          [s.id]
        );
        if (locked.rows.length === 0) return;

        await client.query(
          "UPDATE game_sessions SET status = 'cancelled', ended_at = NOW(), updated_at = NOW() WHERE id = $1",
          [s.id]
        );

        const participants = await client.query(
          'SELECT user_id, entry_fee_paid FROM game_participants WHERE session_id = $1',
          [s.id]
        );

        for (const p of participants.rows) {
          if (this.botUserIds.has(p.user_id)) continue;
          await creditWallet(client, {
            userId: p.user_id,
            amount: parseFloat(p.entry_fee_paid),
            type: 'refund',
            referenceId: s.id,
            referenceType: 'game_session',
            description: `Refund - game ${s.session_code} interrupted by server restart`,
            isDemo: s.is_demo,
          });
        }
      });
      console.log(`[GameManager] Recovered & refunded interrupted session ${s.session_code}`);
    }
  }

  /**
   * Player requests to join a room.
   * cardNumber: 1–200, chosen by the player to identify their card.
   */
  async joinRoom(socket, { roomId, userId, cardNumber }) {
    try {
      await this.ready;

      if (!roomId) {
        return socket.emit('error', { message: 'Room ID is required.' });
      }

      // Check user status and self-exclusion
      const userRes = await query(
        'SELECT self_excluded, self_exclusion_until, account_status FROM users WHERE id = $1',
        [userId]
      );
      const user = userRes.rows[0];
      if (!user || user.account_status !== 'active') {
        return socket.emit('error', { message: 'Your account is not active.' });
      }
      if (user.self_excluded && (!user.self_exclusion_until || new Date(user.self_exclusion_until) > new Date())) {
        return socket.emit('error', { message: 'You are self-excluded from playing.' });
      }

      // Get room config
      const roomRes = await query('SELECT * FROM bingo_rooms WHERE id = $1 AND is_active = true', [roomId]);
      if (roomRes.rows.length === 0) {
        return socket.emit('error', { message: 'Room not found or inactive' });
      }
      const room = roomRes.rows[0];

      // If player already has cards in an active/waiting/starting session for this room, add another card or rejoin
      const existingParts = await query(
        `SELECT s.id as session_id, s.status, s.total_players, s.total_prize_pool, s.winner_prize,
                s.called_numbers, gp.card_number, gp.auto_mark, bc.card_numbers as card, bc.id as card_id
         FROM game_participants gp
         JOIN game_sessions s ON s.id = gp.session_id
         JOIN bingo_cards bc ON bc.id = gp.card_id
         WHERE s.room_id = $1 AND s.status IN ('waiting','starting','active') AND gp.user_id = $2
         ORDER BY gp.joined_at ASC`,
        [roomId, userId]
      );

      // If rejoining (no new cardNumber provided), send all existing cards
      if (existingParts.rows.length > 0 && !cardNumber) {
        const firstRow = existingParts.rows[0];
        socket.join(`session:${firstRow.session_id}`);
        const activeMem = this.activeSessions.get(firstRow.session_id);
        const allCards = existingParts.rows.map(p => ({ card: p.card, card_number: p.card_number, card_id: p.card_id }));
        socket.emit('joined_game', {
          session_id: firstRow.session_id,
          room_name: room.name,
          entry_fee: room.entry_fee,
          card: firstRow.card,
          card_number: firstRow.card_number,
          cards: allCards,
          called_numbers: activeMem?.session?.called_numbers || firstRow.called_numbers || [],
          total_players: firstRow.total_players,
          prize_pool: firstRow.total_prize_pool,
          winner_prize: firstRow.winner_prize,
          status: firstRow.status,
          countdown_seconds: activeMem?.remaining || 0,
          auto_mark: firstRow.auto_mark,
          rejoined: true,
        });
        return;
      }

      // If player already has cards in this session, check they haven't exceeded max 3 cards
      if (existingParts.rows.length > 0) {
        const existingSessionId = existingParts.rows[0].session_id;
        if (existingParts.rows.length >= 3) {
          return socket.emit('error', { message: 'You can select a maximum of 3 cards per game.' });
        }
        // Check the requested card isn't already taken
        const cardNum = parseInt(cardNumber, 10);
        if (!Number.isInteger(cardNum) || cardNum < 1 || cardNum > 200) {
          return socket.emit('error', { message: 'Please select a card number between 1 and 200.' });
        }
        const cardTakenCheck = await query(
          'SELECT id FROM game_participants WHERE session_id = $1 AND card_number = $2',
          [existingSessionId, cardNum]
        );
        if (cardTakenCheck.rows.length > 0) {
          return socket.emit('error', { message: `Card #${cardNum} is already taken. Please choose a different card.` });
        }

        const isDemo = process.env.DEMO_MODE === 'true';
        const newCard = generateBingoCard(cardNum);
        const newParticipantId = uuidv4();
        const newCardId = uuidv4();

        const addOutcome = await withTransaction(async (client) => {
          const sessionRow = await client.query(
            "SELECT * FROM game_sessions WHERE id = $1 FOR UPDATE", [existingSessionId]
          );
          if (sessionRow.rows.length === 0) return { error: 'Session not found' };
          const sess = sessionRow.rows[0];

          const tx = await debitWallet(client, {
            userId, amount: parseFloat(room.entry_fee), type: 'game_entry',
            referenceId: sess.id, referenceType: 'game_session',
            description: `Extra card for ${room.name} (card #${cardNum})`, isDemo,
          });

          await client.query(
            `INSERT INTO game_participants (id, session_id, user_id, card_id, entry_fee_paid, wallet_transaction_id, auto_mark, is_demo, card_number)
             VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)`,
            [newParticipantId, sess.id, userId, newCardId, room.entry_fee, tx.transactionId, isDemo, cardNum]
          );
          await client.query(
            `INSERT INTO bingo_cards (id, session_id, user_id, participant_id, card_numbers)
             VALUES ($1, $2, $3, $4, $5)`,
            [newCardId, sess.id, userId, newParticipantId, JSON.stringify(newCard)]
          );

          const commissionPct = parseFloat(room.platform_commission_percent ?? 15);
          const newPrizePool = +(parseFloat(sess.total_prize_pool) + parseFloat(room.entry_fee)).toFixed(2);
          const commission = +(newPrizePool * commissionPct / 100).toFixed(2);
          const winnerPrize = +(newPrizePool - commission).toFixed(2);

          const updated = await client.query(
            `UPDATE game_sessions SET total_players = total_players + 1, total_prize_pool = $1,
              platform_commission = $2, winner_prize = $3, updated_at = NOW()
             WHERE id = $4 RETURNING *`,
            [newPrizePool, commission, winnerPrize, sess.id]
          );
          return { ok: true, session: updated.rows[0], newCard, cardNum: cardNum, newCardId };
        });

        if (addOutcome.error) return socket.emit('error', { message: addOutcome.error });

        // Fetch all cards for this user now
        const allPartsNow = await query(
          `SELECT gp.card_number, bc.card_numbers as card, bc.id as card_id
           FROM game_participants gp JOIN bingo_cards bc ON bc.id = gp.card_id
           WHERE gp.session_id = $1 AND gp.user_id = $2 ORDER BY gp.joined_at ASC`,
          [existingSessionId, userId]
        );
        const activeMem = this.activeSessions.get(existingSessionId);
        if (activeMem) {
          activeMem.session.total_players = addOutcome.session.total_players;
          activeMem.session.total_prize_pool = addOutcome.session.total_prize_pool;
          activeMem.session.winner_prize = addOutcome.session.winner_prize;
        }

        socket.join(`session:${existingSessionId}`);
        socket.emit('card_added', {
          session_id: existingSessionId,
          new_card: addOutcome.newCard,
          new_card_number: addOutcome.cardNum,
          new_card_id: addOutcome.newCardId,
          cards: allPartsNow.rows.map(p => ({ card: p.card, card_number: p.card_number, card_id: p.card_id })),
          total_players: addOutcome.session.total_players,
          prize_pool: addOutcome.session.total_prize_pool,
          winner_prize: addOutcome.session.winner_prize,
        });

        this.io.to(`session:${existingSessionId}`).emit('room_update', {
          total_players: addOutcome.session.total_players,
          prize_pool: addOutcome.session.total_prize_pool,
          winner_prize: addOutcome.session.winner_prize,
        });
        return;
      }

      // Validate card number (1–200)
      const cardNum = parseInt(cardNumber, 10);
      if (!Number.isInteger(cardNum) || cardNum < 1 || cardNum > 200) {
        return socket.emit('error', { message: 'Please select a card number between 1 and 200.' });
      }

      const card = generateBingoCard(cardNum);
      const participantId = uuidv4();
      const cardId = uuidv4();
      const isDemo = process.env.DEMO_MODE === 'true';

      let session;
      const outcome = await withTransaction(async (client) => {
        // Prevent concurrent creation of duplicate waiting sessions for the same room
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [roomId]);

        const existingSession = await client.query(
          "SELECT * FROM game_sessions WHERE room_id = $1 AND status IN ('waiting','starting') ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
          [roomId]
        );

        if (existingSession.rows.length > 0) {
          session = existingSession.rows[0];
        } else {
          const sessionId = uuidv4();
          const sessionCode = `${room.tier.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
          const created = await client.query(
            `INSERT INTO game_sessions (id, room_id, session_code, status, total_players, total_prize_pool,
              platform_commission, winner_prize, called_numbers, is_demo)
             VALUES ($1, $2, $3, 'waiting', 0, 0, 0, 0, '{}', $4)
             RETURNING *`,
            [sessionId, room.id, sessionCode, isDemo]
          );
          session = created.rows[0];
        }

        if (session.total_players >= room.max_players) {
          return { error: 'Room is full. Please wait for the next game.' };
        }

        const cardTaken = await client.query(
          'SELECT id FROM game_participants WHERE session_id = $1 AND card_number = $2',
          [session.id, cardNum]
        );
        if (cardTaken.rows.length > 0) {
          return { error: `Card #${cardNum} is already taken. Please choose a different card.` };
        }

        const tx = await debitWallet(client, {
          userId,
          amount: parseFloat(room.entry_fee),
          type: 'game_entry',
          referenceId: session.id,
          referenceType: 'game_session',
          description: `Entry fee for ${room.name}`,
          isDemo,
        });

        await client.query(
          `INSERT INTO game_participants (id, session_id, user_id, card_id, entry_fee_paid, wallet_transaction_id, auto_mark, is_demo, card_number)
           VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)`,
          [participantId, session.id, userId, cardId, room.entry_fee, tx.transactionId, isDemo, cardNum]
        );

        await client.query(
          `INSERT INTO bingo_cards (id, session_id, user_id, participant_id, card_numbers)
           VALUES ($1, $2, $3, $4, $5)`,
          [cardId, session.id, userId, participantId, JSON.stringify(card)]
        );

        const commissionPct = parseFloat(room.platform_commission_percent ?? 15);
        const newTotal = session.total_players + 1;
        const newPrizePool = +(parseFloat(session.total_prize_pool) + parseFloat(room.entry_fee)).toFixed(2);
        const commission = +(newPrizePool * commissionPct / 100).toFixed(2);
        const winnerPrize = +(newPrizePool - commission).toFixed(2);

        const updated = await client.query(
          `UPDATE game_sessions SET
            total_players = $1,
            total_prize_pool = $2,
            platform_commission = $3,
            winner_prize = $4,
            updated_at = NOW()
           WHERE id = $5
           RETURNING *`,
          [newTotal, newPrizePool, commission, winnerPrize, session.id]
        );
        session = updated.rows[0];
        if (this.demoBotsEnabled && session.status === 'waiting') {
          session = await this.seedBotsIntoSession(client, session, room);
        }
        return { ok: true };
      });

      if (outcome.error) {
        return socket.emit('error', { message: outcome.error });
      }

      // Sync in-memory session if already scheduled
      const activeMem = this.activeSessions.get(session.id);
      if (activeMem) {
        activeMem.session.total_players = session.total_players;
        activeMem.session.total_prize_pool = session.total_prize_pool;
        activeMem.session.winner_prize = session.winner_prize;
      }

      // Join Socket.IO room
      socket.join(`session:${session.id}`);

      // Send card to player
      socket.emit('joined_game', {
        session_id: session.id,
        room_name: room.name,
        entry_fee: room.entry_fee,
        card,
        card_number: cardNum,
        cards: [{ card, card_number: cardNum, card_id: cardId }],
        called_numbers: activeMem?.session?.called_numbers || session.called_numbers || [],
        total_players: session.total_players,
        prize_pool: session.total_prize_pool,
        winner_prize: session.winner_prize,
        status: session.status,
        countdown_seconds: activeMem?.remaining || 0,
        auto_mark: true,
      });

      // Broadcast updated player count to room
      this.io.to(`session:${session.id}`).emit('room_update', {
        total_players: session.total_players,
        prize_pool: session.total_prize_pool,
        winner_prize: session.winner_prize,
      });

      // Check if we can start
      if (session.total_players >= room.min_players && session.status === 'waiting') {
        await this.scheduleStart(session, room);
      }
    } catch (error) {
      console.error('joinRoom error:', error.message);
      socket.emit('error', { message: error.message || 'Failed to join room' });
    }
  }

  /**
   * Re-attach a reconnected socket to an active/waiting/starting session.
   */
  async rejoinSession(socket, { sessionId, userId }) {
    try {
      await this.ready;
      if (!sessionId) return;

      const res = await query(
        `SELECT s.id as session_id, s.status, s.total_players, s.total_prize_pool, s.winner_prize,
                s.called_numbers, r.name as room_name, r.entry_fee,
                gp.card_number, gp.auto_mark, bc.card_numbers as card, bc.id as card_id
         FROM game_participants gp
         JOIN game_sessions s ON s.id = gp.session_id
         JOIN bingo_rooms r ON r.id = s.room_id
         JOIN bingo_cards bc ON bc.id = gp.card_id
         WHERE gp.session_id = $1 AND gp.user_id = $2 AND s.status IN ('waiting','starting','active')
         ORDER BY gp.joined_at ASC`,
        [sessionId, userId]
      );

      if (res.rows.length === 0) return;

      const firstRow = res.rows[0];
      const allCards = res.rows.map(r => ({ card: r.card, card_number: r.card_number, card_id: r.card_id }));
      socket.join(`session:${sessionId}`);
      const activeMem = this.activeSessions.get(sessionId);

      socket.emit('joined_game', {
        session_id: firstRow.session_id,
        room_name: firstRow.room_name,
        entry_fee: firstRow.entry_fee,
        card: firstRow.card,
        card_number: firstRow.card_number,
        cards: allCards,
        called_numbers: activeMem?.session?.called_numbers || firstRow.called_numbers || [],
        total_players: activeMem?.session?.total_players ?? firstRow.total_players,
        prize_pool: activeMem?.session?.total_prize_pool ?? firstRow.total_prize_pool,
        winner_prize: activeMem?.session?.winner_prize ?? firstRow.winner_prize,
        status: activeMem?.session?.status || firstRow.status,
        countdown_seconds: activeMem?.remaining || 0,
        auto_mark: firstRow.auto_mark,
        rejoined: true,
      });
    } catch (error) {
      console.error('rejoinSession error:', error.message);
    }
  }

  /**
   * Schedule game start countdown.
   */
  async scheduleStart(session, room) {
    if (this.activeSessions.has(session.id)) return;

    // Reserve entry synchronously before awaiting DB queries
    const sessionData = {
      session,
      room,
      ticker: null,
      remaining: 30,
      callingOrder: null,
      callingInterval: null,
      winnerDeclared: false,
    };
    this.activeSessions.set(session.id, sessionData);

    try {
      const settingRes = await query(
        "SELECT value FROM platform_settings WHERE key = 'game_start_countdown_seconds'"
      );
      const countdownSeconds = Math.max(5, parseInt(settingRes.rows[0]?.value, 10) || 30);
      sessionData.remaining = countdownSeconds;

      await query(
        "UPDATE game_sessions SET status = 'starting', updated_at = NOW() WHERE id = $1",
        [session.id]
      );
      session.status = 'starting';

      this.io.to(`session:${session.id}`).emit('game_starting', {
        countdown_seconds: countdownSeconds,
        message: `Game starting in ${countdownSeconds} seconds!`,
      });

      const ticker = setInterval(() => {
        sessionData.remaining--;
        this.io.to(`session:${session.id}`).emit('countdown', { remaining: sessionData.remaining });
        if (sessionData.remaining <= 0) {
          clearInterval(ticker);
          sessionData.ticker = null;
          this.startGame(session, room).catch((err) => {
            console.error('startGame error:', err.message);
          });
        }
      }, 1000);

      sessionData.ticker = ticker;
    } catch (error) {
      this.activeSessions.delete(session.id);
      throw error;
    }
  }

  /**
   * Start the actual game — begin number calling.
   */
  async startGame(session, room) {
    const sessionData = this.activeSessions.get(session.id);
    if (!sessionData) return;

    const callingOrder = generateCallingOrder();

    const botIds = Array.from(this.botUserIds);
    let botCards = [];
    if (botIds.length > 0) {
      const botCardsRes = await query(
        `SELECT bc.id AS card_id, bc.user_id, bc.card_numbers
         FROM bingo_cards bc
         WHERE bc.session_id = $1 AND bc.user_id = ANY($2::uuid[])`,
        [session.id, botIds]
      );
      botCards = botCardsRes.rows;
    }

    let winningPatterns = ['horizontal', 'vertical', 'diagonal', 'full_house', 'four_corners'];
    try {
      const parsedPatterns = Array.isArray(room.winning_patterns)
        ? room.winning_patterns
        : JSON.parse(room.winning_patterns || '[]');
      if (Array.isArray(parsedPatterns) && parsedPatterns.length > 0) {
        winningPatterns = parsedPatterns;
      }
    } catch {
      // Keep default winning patterns
    }
    sessionData.botCards = botCards;
    sessionData.winningPatterns = winningPatterns;
    sessionData.botWinTimer = null;

    await query(
      "UPDATE game_sessions SET status = 'active', started_at = NOW(), updated_at = NOW() WHERE id = $1",
      [session.id]
    );
    session.status = 'active';
    session.started_at = new Date();
    session.called_numbers = [];

    this.io.to(`session:${session.id}`).emit('game_started', {
      message: 'The game has started! Good luck!',
      total_players: session.total_players,
      prize_pool: session.total_prize_pool,
    });

    let callingIndex = 0;
    const intervalMs = (room.number_call_interval_seconds || 5) * 1000;

    const callingInterval = setInterval(async () => {
      try {
        if (!this.activeSessions.has(session.id) || session.status !== 'active' || sessionData.winnerDeclared) {
          clearInterval(callingInterval);
          return;
        }

        if (callingIndex >= 75) {
          clearInterval(callingInterval);
          await this.endGame(session, 'no_winner');
          return;
        }

        const number = callingOrder[callingIndex];
        callingIndex++;

        session.called_numbers = session.called_numbers || [];
        session.called_numbers.push(number);

        await query(
          'UPDATE game_sessions SET called_numbers = array_append(called_numbers, $1), current_number = $1, numbers_called_count = $2, updated_at = NOW() WHERE id = $3',
          [number, callingIndex, session.id]
        );

        this.io.to(`session:${session.id}`).emit('number_called', {
          number,
          called_count: callingIndex,
          called_numbers: session.called_numbers,
        });

        // Auto-claim Bingo for demo players when one completes a winning pattern
        if (
          !sessionData.winnerDeclared &&
          !sessionData.botWinTimer &&
          sessionData.botCards &&
          sessionData.botCards.length > 0
        ) {
          for (const botCard of sessionData.botCards) {
            const winCheck = validateWin(
              botCard.card_numbers,
              session.called_numbers,
              sessionData.winningPatterns
            );
            if (winCheck.isWinner) {
              const winDelayMs = Math.min(1800, Math.max(500, Math.floor(intervalMs * 0.5)));
              const winCalledCount = callingIndex;
              sessionData.botWinTimer = setTimeout(() => {
                sessionData.botWinTimer = null;
                if (
                  !this.activeSessions.has(session.id) ||
                  sessionData.winnerDeclared ||
                  session.status !== 'active'
                ) {
                  return;
                }
                this.declareWinner({
                  sessionId: session.id,
                  userId: botCard.user_id,
                  cardId: botCard.card_id,
                  pattern: winCheck.pattern,
                  calledCount: winCalledCount,
                  commissionPercent: parseFloat(room.platform_commission_percent ?? 15),
                }).catch((err) => {
                  console.error(`Bot winner declaration error for session ${session.id}:`, err.message);
                });
              }, winDelayMs);
              break;
            }
          }
        }
      } catch (err) {
        console.error(`Number calling error for session ${session.id}:`, err.message);
      }
    }, intervalMs);

    sessionData.callingOrder = callingOrder;
    sessionData.callingInterval = callingInterval;
    sessionData.callingIndex = 0;
    sessionData.session = session;
  }

  /**
   * Player claims BINGO — server validates.
   */
  async claimBingo(socket, { sessionId, userId }) {
    try {
      const sessionData = this.activeSessions.get(sessionId);
      if (!sessionData) {
        return socket.emit('bingo_rejected', { message: 'No active game session' });
      }

      const { session } = sessionData;
      if (session.status !== 'active' || sessionData.winnerDeclared) {
        return socket.emit('bingo_rejected', { message: 'Game is not active' });
      }

      // Fetch ALL of the player's cards
      const cardRes = await query(
        'SELECT bc.card_numbers, bc.id as card_id FROM bingo_cards bc WHERE bc.session_id = $1 AND bc.user_id = $2',
        [sessionId, userId]
      );
      if (cardRes.rows.length === 0) {
        return socket.emit('bingo_rejected', { message: 'Card not found' });
      }

      const calledNumbers = session.called_numbers || [];
      const roomRes = await query('SELECT winning_patterns, platform_commission_percent FROM bingo_rooms WHERE id = $1', [session.room_id]);
      const patterns = roomRes.rows[0]?.winning_patterns || ['horizontal', 'vertical', 'diagonal', 'full_house', 'four_corners'];
      const commissionPercent = parseFloat(roomRes.rows[0]?.platform_commission_percent ?? 15);

      // Check each card for a win
      let winningCard = null;
      let winningPattern = null;
      for (const row of cardRes.rows) {
        const { isWinner, pattern } = validateWin(row.card_numbers, calledNumbers, patterns);
        if (isWinner) { winningCard = row; winningPattern = pattern; break; }
      }

      if (!winningCard) {
        return socket.emit('bingo_rejected', { message: 'No winning pattern detected on your cards.' });
      }

      const declared = await this.declareWinner({
        sessionId,
        userId,
        cardId: winningCard.card_id,
        pattern: winningPattern,
        calledCount: calledNumbers.length,
        commissionPercent,
      });

      if (!declared) {
        return socket.emit('bingo_rejected', { message: 'A winner has already been declared for this game.' });
      }
    } catch (error) {
      console.error('claimBingo error:', error.message);
      socket.emit('bingo_rejected', { message: 'Error validating your card' });
    }
  }

  /**
   * Declare and process winner with prize distribution atomically.
   */
  async declareWinner({ sessionId, userId, cardId, pattern, calledCount, commissionPercent = 15 }) {
    const sessionData = this.activeSessions.get(sessionId);
    if (!sessionData || sessionData.winnerDeclared) return false;

    sessionData.winnerDeclared = true;
    const { session, callingInterval, ticker, botWinTimer } = sessionData;

    if (callingInterval) clearInterval(callingInterval);
    if (ticker) clearInterval(ticker);
    if (botWinTimer) {
      clearTimeout(botWinTimer);
      sessionData.botWinTimer = null;
    }

    const isBotWinner = this.botUserIds.has(userId);
    let prizeAmount = 0;
    let committed = false;

    try {
      await withTransaction(async (client) => {
        const sessionRes = await client.query(
          "SELECT * FROM game_sessions WHERE id = $1 AND status = 'active' FOR UPDATE",
          [sessionId]
        );
        if (sessionRes.rows.length === 0) {
          return;
        }

        const existingWinner = await client.query(
          'SELECT id FROM winners WHERE session_id = $1',
          [sessionId]
        );
        if (existingWinner.rows.length > 0) {
          return;
        }

        const liveSession = sessionRes.rows[0];
        prizeAmount = parseFloat(liveSession.winner_prize);
        const commissionAmount = parseFloat(liveSession.platform_commission || 0);
        const isDemo = Boolean(liveSession.is_demo || isBotWinner);

        let tx = { transactionId: null };
        let commissionTxId = null;

        if (!isBotWinner) {
          // Credit real winner
          tx = await creditWallet(client, {
            userId,
            amount: prizeAmount,
            type: 'prize_win',
            referenceId: sessionId,
            referenceType: 'game_session',
            description: `Bingo prize – ${pattern} – ${liveSession.session_code}`,
            isDemo: liveSession.is_demo,
          });

          // Credit platform commission to superadmin/owner wallet
          if (commissionAmount > 0) {
            const ownerRes = await client.query(
              `SELECT u.id
               FROM users u
               JOIN wallets w ON w.user_id = u.id
               WHERE u.role IN ('superadmin', 'admin') AND u.account_status = 'active'
               ORDER BY CASE WHEN u.role = 'superadmin' THEN 0 ELSE 1 END, u.created_at ASC
               LIMIT 1`
            );

            if (ownerRes.rows.length > 0) {
              const ownerTx = await creditWallet(client, {
                userId: ownerRes.rows[0].id,
                amount: commissionAmount,
                type: 'platform_commission',
                referenceId: sessionId,
                referenceType: 'game_session',
                description: `Platform commission (${commissionPercent}%) – ${liveSession.session_code}`,
                isDemo: liveSession.is_demo,
              });
              commissionTxId = ownerTx.transactionId;
            }
          }
        }

        // Record winner
        await client.query(
          `INSERT INTO winners (session_id, user_id, card_id, winning_pattern, numbers_called_at_win,
            prize_amount, wallet_transaction_id, is_validated, validated_at, is_demo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW(), $8)`,
          [sessionId, userId, cardId, pattern, calledCount, prizeAmount, tx.transactionId, isDemo]
        );

        // Update participant
        await client.query(
          'UPDATE game_participants SET is_winner = true, prize_won = $1, prize_transaction_id = $2, bingo_called_at = NOW() WHERE session_id = $3 AND user_id = $4',
          [prizeAmount, tx.transactionId, sessionId, userId]
        );

        // Mark card as winning
        await client.query(
          'UPDATE bingo_cards SET is_winner = true, winning_pattern = $1, validated_at = NOW() WHERE id = $2',
          [pattern, cardId]
        );

        // Complete the session
        await client.query(
          `UPDATE game_sessions SET status = 'completed', ended_at = NOW(),
           duration_seconds = EXTRACT(EPOCH FROM (NOW() - started_at))::int, updated_at = NOW()
           WHERE id = $1`,
          [sessionId]
        );

        // Record prize distribution
        await client.query(
          `INSERT INTO prize_distributions (session_id, total_entry_fees, platform_commission_percent,
            platform_commission_amount, prize_pool, winners_count, prize_per_winner, is_distributed, distributed_at)
           VALUES ($1, $2, $3, $4, $5, 1, $6, $7, NOW())`,
          [
            sessionId,
            liveSession.total_prize_pool,
            commissionPercent,
            isBotWinner ? 0 : liveSession.platform_commission,
            liveSession.winner_prize,
            prizeAmount,
            !isBotWinner,
          ]
        );

        if (!isBotWinner) {
          // Notify real winner
          await client.query(
            "INSERT INTO notifications (user_id, title, message, type, metadata) VALUES ($1, 'You Won! 🎉', $2, 'success', $3)",
            [userId, `Congratulations! You won ${prizeAmount} ETB with a ${pattern} pattern!`,
             JSON.stringify({ session_id: sessionId, prize: prizeAmount })]
          );

          // Audit
          await client.query(
            "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'bingo_winner', 'game_session', $2, $3)",
            [userId, sessionId, JSON.stringify({
              prize: prizeAmount,
              platform_commission: commissionAmount,
              commission_transaction_id: commissionTxId,
              pattern,
              called_count: calledCount,
            })]
          );
        }

        committed = true;
      });
    } catch (error) {
      sessionData.winnerDeclared = false;
      throw error;
    }

    if (!committed) return false;

    session.status = 'completed';

    const winnerRes = await query('SELECT full_name, player_id FROM users WHERE id = $1', [userId]);
    const winner = winnerRes.rows[0];

    // Fetch winning card to show preview to all players
    const cardRes = await query('SELECT card_numbers FROM bingo_cards WHERE id = $1', [cardId]);
    const winningCardNumbers = cardRes.rows[0]?.card_numbers || null;

    this.io.to(`session:${sessionId}`).emit('game_over', {
      winner: {
        player_id: winner.player_id,
        name: winner.full_name,
        pattern,
        prize: prizeAmount,
        card: winningCardNumbers,
        called_numbers: session.called_numbers || [],
      },
      message: `🎉 ${winner.full_name} won ${prizeAmount} ETB with ${pattern}!`,
      called_count: calledCount,
    });

    this.activeSessions.delete(sessionId);
    await this.pruneOldCalledNumbers();
    this.scheduleRoomBotReseed(session.room_id, 4000);
    return true;
  }

  /**
   * Clear called_numbers on completed/cancelled Bingo sessions older than the latest 5 games.
   */
  async pruneOldCalledNumbers() {
    try {
      await query(`
        UPDATE game_sessions
        SET called_numbers = '{}'
        WHERE status IN ('completed', 'cancelled')
          AND COALESCE(array_length(called_numbers, 1), 0) > 0
          AND id NOT IN (
            SELECT id FROM game_sessions
            WHERE status = 'completed'
            ORDER BY ended_at DESC NULLS LAST, created_at DESC
            LIMIT 5
          )
      `);
    } catch (err) {
      console.warn('[GameManager] Called-numbers prune skipped:', err.message);
    }
  }

  /**
   * End a game with no winner.
   */
  async endGame(session, reason) {
    const activeData = this.activeSessions.get(session.id);
    if (activeData?.botWinTimer) {
      clearTimeout(activeData.botWinTimer);
      activeData.botWinTimer = null;
    }

    session.status = 'completed';
    const startTime = session.started_at ? new Date(session.started_at) : new Date();
    const duration = Math.max(0, Math.floor((Date.now() - startTime.getTime()) / 1000));

    await query(
      `UPDATE game_sessions SET status = 'completed', ended_at = NOW(),
       duration_seconds = $1, updated_at = NOW() WHERE id = $2`,
      [duration, session.id]
    );

    if (reason === 'no_winner') {
      const participants = await query(
        'SELECT user_id, entry_fee_paid FROM game_participants WHERE session_id = $1',
        [session.id]
      );

      for (const p of participants.rows) {
        if (this.botUserIds.has(p.user_id)) continue;
        await withTransaction(async (client) => {
          await creditWallet(client, {
            userId: p.user_id,
            amount: parseFloat(p.entry_fee_paid),
            type: 'refund',
            referenceId: session.id,
            referenceType: 'game_session',
            description: 'Refund - no winner declared',
            isDemo: session.is_demo,
          });
        });
      }

      this.io.to(`session:${session.id}`).emit('game_over', {
        winner: null,
        message: 'Game ended with no winner. Entry fees have been refunded.',
      });
    }

    this.activeSessions.delete(session.id);
    await this.pruneOldCalledNumbers();
    this.scheduleRoomBotReseed(session.room_id, 4000);
  }

  /**
   * Handle player disconnect.
   */
  handleDisconnect(socket, userId) {
    console.log(`Player ${userId} disconnected from socket ${socket.id}`);
  }
}

module.exports = GameManager;
