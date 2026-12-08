const jwt = require('jsonwebtoken');
const { query } = require('../database/db');
const GameManager = require('./GameManager');
const KenoManager = require('./KenoManager');

/**
 * Initialize Socket.IO event handlers.
 */
function initializeSocket(io) {
  const gameManager = new GameManager(io);
  const kenoManager = new KenoManager(io);

  // JWT authentication middleware for sockets
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const result = await query(
        'SELECT id, player_id, full_name, account_status, role, self_excluded, self_exclusion_until FROM users WHERE id = $1',
        [decoded.userId]
      );

      if (result.rows.length === 0) return next(new Error('User not found'));
      if (result.rows[0].account_status !== 'active') return next(new Error('Account not active'));

      socket.userId = decoded.userId;
      socket.user = result.rows[0];
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.user.player_id} (${socket.id})`);
    socket.join(`user:${socket.userId}`);

    // Keno live room subscription
    socket.on('keno:join', async () => {
      socket.join('keno');
      try {
        const state = await kenoManager.getPublicState(socket.userId);
        socket.emit('keno:state', state);
      } catch {}
    });

    socket.on('keno:leave', () => {
      socket.leave('keno');
    });

    // Fast WebSocket Keno bet placement (bypasses HTTP/CORS overhead)
    socket.on('keno:bet_batch', async (data = {}, ack) => {
      try {
        const result = await kenoManager.placeBetBatch(socket.userId, {
          tickets: data.tickets,
          user: socket.user,
        });
        if (typeof ack === 'function') {
          ack({ success: true, data: result });
        }
      } catch (err) {
        if (typeof ack === 'function') {
          ack({ success: false, message: err.message || 'Failed to place Keno ticket' });
        }
      }
    });

    // Player joins a bingo room
    socket.on('join_room', async (data = {}) => {
      // Block admins from playing
      if (['admin', 'superadmin'].includes(socket.user.role)) {
        return socket.emit('error', { message: 'Administrators cannot play games.' });
      }
      const { room_id, card_number } = data;
      await gameManager.joinRoom(socket, { roomId: room_id, userId: socket.userId, cardNumber: card_number });
    });

    // Rejoin an active session (e.g., after route navigation or reconnect)
    socket.on('rejoin_session', async (data = {}) => {
      const { session_id } = data;
      await gameManager.rejoinSession(socket, { sessionId: session_id, userId: socket.userId });
    });

    // Player claims BINGO
    socket.on('claim_bingo', async (data = {}) => {
      const { session_id } = data;
      await gameManager.claimBingo(socket, { sessionId: session_id, userId: socket.userId });
    });

    // Player manually marks a number on their card (for display purposes)
    socket.on('mark_number', (data) => {
      // Client-side marking is cosmetic only; server validates independently
      socket.emit('number_marked', { number: data.number });
    });

    // Toggle auto-mark
    socket.on('toggle_auto_mark', async (data) => {
      const { session_id, enabled } = data;
      try {
        await query(
          'UPDATE game_participants SET auto_mark = $1 WHERE session_id = $2 AND user_id = $3',
          [enabled, session_id, socket.userId]
        );
        socket.emit('auto_mark_updated', { enabled });
      } catch (e) {
        socket.emit('error', { message: 'Failed to update auto-mark' });
      }
    });

    // Spectate a session (view without playing)
    socket.on('spectate_session', async (data = {}) => {
      const { session_id } = data;
      if (!session_id) return;
      try {
        const res = await query(
          `SELECT s.status, s.total_players, s.winner_prize, s.called_numbers, s.current_number
           FROM game_sessions s WHERE s.id = $1`,
          [session_id]
        );
        if (res.rows.length === 0) return;
        socket.join(`session:${session_id}`);
        socket.emit('session_state', res.rows[0]);
      } catch {}
    });

    // Leave room (spectate or early exit — no refund)
    socket.on('leave_room', (data) => {
      const { session_id } = data;
      socket.leave(`session:${session_id}`);
      socket.emit('left_room', { session_id });
    });

    // Chat (optional future feature)
    socket.on('room_chat', (data) => {
      const { session_id, message } = data;
      if (!message || message.length > 200) return;
      io.to(`session:${session_id}`).emit('chat_message', {
        player_id: socket.user.player_id,
        message: message.trim(),
        timestamp: new Date().toISOString(),
      });
    });

    socket.on('disconnect', () => {
      console.log(`[Socket] Disconnected: ${socket.user?.player_id} (${socket.id})`);
      gameManager.handleDisconnect(socket, socket.userId);
    });
  });

  return { gameManager, kenoManager };
}

module.exports = initializeSocket;
