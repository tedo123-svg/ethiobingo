import { useEffect } from 'react';
import { io } from 'socket.io-client';
import useAuthStore from '../store/authStore';
import useGameStore from '../store/gameStore';
import toast from 'react-hot-toast';
import { getSocketUrl } from '../lib/config';

// Singleton socket instance so route transitions do not drop room membership
let sharedSocket = null;
let sharedToken = null;

function getOrCreateSocket(token) {
  if (sharedSocket && sharedToken === token) {
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    sharedToken = null;
  }

  const socket = io(getSocketUrl(), {
    auth: { token },
    transports: ['websocket'],  // skip polling, go straight to WebSocket
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 2000,
    timeout: 20000,
  });

  sharedSocket = socket;
  sharedToken = token;

  socket.on('connect', () => {
    console.log('[Socket] Connected:', socket.id);
    const { currentSession } = useGameStore.getState();
    if (currentSession) {
      socket.emit('rejoin_session', { session_id: currentSession });
    }
  });

  socket.on('connect_error', (err) => {
    console.error('[Socket] Connection error:', err.message);
  });

  socket.on('disconnect', (reason) => {
    console.log('[Socket] Disconnected:', reason);
  });

  socket.on('joined_game', (data) => {
    useGameStore.getState().joinedGame(data);
    useAuthStore.getState().refreshBalance(true);
    if (!data.rejoined) {
      toast.success(`Joined ${data.room_name}! Entry fee: ${data.entry_fee} ETB`);
    }
  });

  socket.on('card_added', (data) => {
    useGameStore.getState().cardAdded(data);
    useAuthStore.getState().refreshBalance(true);
  });

  socket.on('already_joined', () => {
    toast('You are already in this game.');
  });

  socket.on('game_starting', (data) => {
    useGameStore.getState().gameStarting(data);
    toast(`🎯 ${data.message}`, { duration: 4000 });
  });

  socket.on('countdown', (data) => {
    useGameStore.getState().setCountdown(data.remaining);
  });

  socket.on('game_started', () => {
    useGameStore.getState().gameStarted();
    toast.success('🎮 Game started! Good luck!');
  });

  socket.on('number_called', (data) => {
    useGameStore.getState().numberCalled(data);
  });

  socket.on('room_update', (data) => {
    useGameStore.getState().roomUpdated(data);
  });

  socket.on('game_over', (data) => {
    useGameStore.getState().gameOver(data);
    useAuthStore.getState().refreshBalance(true);
    if (data.winner) {
      toast.success(`🏆 ${data.message}`, { duration: 8000 });
    } else {
      toast(data.message, { duration: 5000 });
    }
  });

  socket.on('bingo_rejected', (data) => {
    toast.error(`❌ ${data.message}`);
  });

  socket.on('chat_message', (data) => {
    useGameStore.getState().addChatMessage(data);
  });

  socket.on('error', (data) => {
    toast.error(data.message || 'An error occurred');
  });

  return socket;
}

export function disconnectSharedSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    sharedToken = null;
  }
  useGameStore.getState().setSocket(null);
}

export function useSocket() {
  const token = useAuthStore((s) => s.token);
  const socket = useGameStore((s) => s.socket);

  useEffect(() => {
    if (!token) {
      disconnectSharedSocket();
      return;
    }

    const s = getOrCreateSocket(token);
    if (useGameStore.getState().socket !== s) {
      useGameStore.getState().setSocket(s);
    }
  }, [token]);

  return socket;
}

