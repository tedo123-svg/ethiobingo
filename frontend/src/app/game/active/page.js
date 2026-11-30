'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaUsers, FaTrophy, FaRobot, FaHandPointer,
  FaComments, FaArrowLeft
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import useGameStore from '../../../store/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import BingoCard from '../../../components/game/BingoCard';
import NumberDisplay from '../../../components/game/NumberDisplay';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import api from '../../../lib/api';

// Client-side win check (mirrors backend logic)
function checkWin(card, markedNumbers) {
  if (!card) return false;
  const cols = ['B', 'I', 'N', 'G', 'O'];
  const grid = cols.map(col => card[col].map(n => n === 0 || markedNumbers.has(n)));

  // Rows
  for (let r = 0; r < 5; r++) {
    if (grid.every(col => col[r])) return true;
  }
  // Columns
  for (let c = 0; c < 5; c++) {
    if (grid[c].every(v => v)) return true;
  }
  // Diagonals
  if ([0,1,2,3,4].every(i => grid[i][i])) return true;
  if ([0,1,2,3,4].every(i => grid[4-i][i])) return true;
  return false;
}

export default function ActiveGamePage() {
  const router = useRouter();
  const { user, isInitialized, initialize, refreshBalance } = useAuthStore();
  const {
    socket, currentSession, myCard, cardNumber, gameStatus, countdown,
    totalPlayers, prizePool, winnerPrize, winner, autoMark,
    calledNumbers, markedNumbers,
    chatMessages, resetGame, joinedGame,
  } = useGameStore();

  const [chatInput, setChatInput] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [restoring, setRestoring] = useState(true);

  useSocket();

  useEffect(() => { initialize(); }, []);
  useEffect(() => { if (isInitialized && !user) router.push('/login'); }, [isInitialized, user]);

  useEffect(() => {
    if (!isInitialized || !user) return;
    if (currentSession) { setRestoring(false); return; }

    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/rooms/my-active');
        if (cancelled) return;
        if (res.data.success && res.data.data) {
          joinedGame({ ...res.data.data, rejoined: true });
          setRestoring(false);
        } else {
          router.push('/rooms');
        }
      } catch {
        if (!cancelled) router.push('/rooms');
      }
    })();
    return () => { cancelled = true; };
  }, [isInitialized, user, currentSession]);

  useEffect(() => {
    if (socket && currentSession) {
      socket.emit('rejoin_session', { session_id: currentSession });
    }
  }, [socket, currentSession]);

  useEffect(() => {
    if (!socket) return;
    const clearClaim = () => setClaiming(false);
    socket.on('bingo_rejected', clearClaim);
    socket.on('game_over', clearClaim);
    return () => {
      socket.off('bingo_rejected', clearClaim);
      socket.off('game_over', clearClaim);
    };
  }, [socket]);

  // Auto-claim: fires when autoMark is on and a win is detected after each number
  useEffect(() => {
    if (!autoMark || gameStatus !== 'active' || claiming || !myCard) return;
    if (checkWin(myCard, markedNumbers)) {
      setClaiming(true);
      socket?.emit('claim_bingo', { session_id: currentSession });
      setTimeout(() => setClaiming(false), 5000);
    }
  }, [markedNumbers]);

  const handleClaimBingo = () => {
    if (!socket || !currentSession || claiming) return;
    setClaiming(true);
    socket.emit('claim_bingo', { session_id: currentSession });
    setTimeout(() => setClaiming(false), 5000);
  };

  const handleLeave = () => {
    if (socket && currentSession) socket.emit('leave_room', { session_id: currentSession });
    resetGame();
    refreshBalance();
    router.push('/rooms');
  };

  const handleSetMode = (isAuto) => {
    const next = isAuto;
    if (socket && currentSession) {
      socket.emit('toggle_auto_mark', { session_id: currentSession, enabled: next });
    }
    useGameStore.setState({ autoMark: next });
    toast(isAuto ? '🤖 Auto mode — system plays for you' : '👆 Manual mode — tap numbers yourself', { duration: 2500 });
  };

  const sendChat = () => {
    if (!chatInput.trim() || !socket || !currentSession) return;
    socket.emit('room_chat', { session_id: currentSession, message: chatInput.trim() });
    setChatInput('');
  };

  if (!isInitialized || !user || restoring || !currentSession) return <PageLoader />;

  const statusLabel = {
    waiting: '⏳ Waiting for players...',
    starting: `🎯 Starting in ${countdown}s`,
    active: '🎮 Game in progress!',
    completed: '✅ Game over',
  }[gameStatus] || '...';

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Game over overlay */}
      <AnimatePresence>
        {(winner || gameStatus === 'completed') && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.7, y: 40 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: 'spring', duration: 0.5 }}
              className="bg-navy-800 border-2 border-gold-500 rounded-3xl p-8 text-center max-w-md w-full shadow-gold-lg"
            >
              {winner ? (
                <>
                  <div className="text-7xl mb-4">🏆</div>
                  <h2 className="text-4xl font-black text-gold-gradient mb-3">
                    {winner.player_id === user.player_id ? 'YOU WON!' : 'Game Over!'}
                  </h2>
                  <p className="text-white text-lg mb-1">
                    <span className="font-bold text-gold-300">{winner.name}</span> wins
                    with <span className="text-gold-400 font-bold capitalize">{winner.pattern}</span>!
                  </p>
                  <p className="text-4xl font-black text-gold-400 my-4">
                    {parseFloat(winner.prize || 0).toFixed(2)} ETB
                  </p>
                  {winner.player_id === user.player_id && (
                    <p className="text-green-400 text-sm mb-4">🎉 Prize credited to your wallet!</p>
                  )}
                </>
              ) : (
                <>
                  <div className="text-7xl mb-4">🎱</div>
                  <h2 className="text-3xl font-black text-white mb-3">Game Ended</h2>
                  <p className="text-gray-300 text-sm mb-6">
                    All 75 numbers were called with no winner. Your entry fee has been refunded.
                  </p>
                </>
              )}
              <button onClick={handleLeave} className="btn-primary w-full text-lg py-3">
                Return to Rooms
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-black text-white">{statusLabel}</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Session: {String(currentSession).slice(0, 8)}…
              {cardNumber && (
                <span className="ml-3 bg-gold-500/20 text-gold-400 border border-gold-500/40 px-2 py-0.5 rounded-full font-bold">
                  Card #{cardNumber}
                </span>
              )}
            </p>
          </div>
          <button onClick={handleLeave}
            className="flex items-center gap-2 btn-secondary text-sm py-2 px-4">
            <FaArrowLeft size={12} /> Leave Room
          </button>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="card py-3 text-center">
            <FaUsers className="text-blue-400 mx-auto mb-1" size={16} />
            <p className="text-white font-bold text-xl">{totalPlayers}</p>
            <p className="text-xs text-gray-500">Players</p>
          </div>
          <div className="card py-3 text-center">
            <FaTrophy className="text-gold-400 mx-auto mb-1" size={16} />
            <p className="text-gold-400 font-bold text-xl">{parseFloat(winnerPrize || 0).toFixed(0)}</p>
            <p className="text-xs text-gray-500">Prize ETB</p>
          </div>
          <div className="card py-3 text-center">
            <div className={`w-3 h-3 rounded-full mx-auto mb-1 ${gameStatus === 'active' ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
            <p className="text-white font-bold text-sm capitalize">{gameStatus || '—'}</p>
            <p className="text-xs text-gray-500">Status</p>
          </div>
        </div>

        {/* Big countdown */}
        {gameStatus === 'starting' && countdown > 0 && (
          <motion.div
            className="text-center py-6 mb-6"
            key={countdown}
            initial={{ scale: 1.3, opacity: 0.5 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <p className="text-gray-400 mb-2">Game starting in</p>
            <p className="text-9xl font-black text-gold-gradient leading-none">{countdown}</p>
            <p className="text-gray-500 text-sm mt-2">Get ready!</p>
          </motion.div>
        )}

        {/* Main area */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left column */}
          <div className="space-y-4">
            <NumberDisplay />

            {gameStatus === 'active' && (
              <>
                {/* Mode selector */}
                <div className="card p-1">
                  <p className="text-xs text-gray-500 text-center mb-2">Game Mode</p>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => handleSetMode(true)}
                      className={`flex flex-col items-center gap-1 py-3 px-2 rounded-xl transition-all text-sm font-bold
                        ${autoMark
                          ? 'bg-gold-gradient text-navy-950'
                          : 'bg-navy-900 text-gray-400 hover:text-white'}`}
                    >
                      <FaRobot size={18} />
                      <span>Auto</span>
                      <span className="text-xs font-normal opacity-70">System plays</span>
                    </button>
                    <button
                      onClick={() => handleSetMode(false)}
                      className={`flex flex-col items-center gap-1 py-3 px-2 rounded-xl transition-all text-sm font-bold
                        ${!autoMark
                          ? 'bg-gold-gradient text-navy-950'
                          : 'bg-navy-900 text-gray-400 hover:text-white'}`}
                    >
                      <FaHandPointer size={18} />
                      <span>Manual</span>
                      <span className="text-xs font-normal opacity-70">You play</span>
                    </button>
                  </div>
                </div>

                {/* BINGO button — only in manual mode */}
                {!autoMark && (
                  <motion.button
                    whileTap={{ scale: 0.93 }}
                    onClick={handleClaimBingo}
                    disabled={claiming}
                    className="w-full py-5 rounded-2xl font-black text-2xl text-navy-950
                               bg-gold-gradient shadow-gold-lg hover:shadow-gold
                               transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {claiming ? '✅ Validating...' : '🎉 BINGO!'}
                  </motion.button>
                )}

                {/* Auto mode status */}
                {autoMark && (
                  <div className="bg-green-900/20 border border-green-700/40 rounded-xl p-3 text-center">
                    <p className="text-green-400 text-sm font-medium">🤖 Auto mode active</p>
                    <p className="text-gray-500 text-xs mt-0.5">System marks numbers and claims BINGO for you</p>
                  </div>
                )}
              </>
            )}

            {/* Chat */}
            <div className="card">
              <button
                onClick={() => setShowChat(!showChat)}
                className="flex items-center justify-between w-full text-sm text-gray-400 hover:text-white"
              >
                <span className="flex items-center gap-2"><FaComments /> Room Chat</span>
                <span>{showChat ? '▲' : '▼'}</span>
              </button>
              {showChat && (
                <div className="mt-3">
                  <div className="h-28 overflow-y-auto space-y-1 mb-2 pr-1">
                    {chatMessages.length === 0
                      ? <p className="text-gray-600 text-xs text-center pt-8">No messages yet</p>
                      : chatMessages.map((m, i) => (
                        <p key={i} className="text-xs">
                          <span className="text-gold-400 font-semibold">{m.player_id}: </span>
                          <span className="text-gray-300">{m.message}</span>
                        </p>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                      placeholder="Say something…"
                      className="input-field flex-1 py-2 text-sm"
                      maxLength={200}
                    />
                    <button onClick={sendChat} className="btn-primary py-2 px-3 text-sm">Send</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Bingo card */}
          <div className="lg:col-span-2">
            {myCard ? (
              <div className="card">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-white">
                    Your Bingo Card {cardNumber && <span className="text-gold-400">#{cardNumber}</span>}
                  </h2>
                  <span className="text-xs bg-green-900/40 text-green-400 px-2 py-1 rounded-full">
                    Centre = FREE space
                  </span>
                </div>
                <BingoCard card={myCard} sessionId={currentSession} />
              </div>
            ) : (
              <div className="card flex items-center justify-center min-h-64">
                <p className="text-gray-500">Waiting for your card…</p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
import toast from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import useGameStore from '../../../store/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import BingoCard from '../../../components/game/BingoCard';
import NumberDisplay from '../../../components/game/NumberDisplay';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import api from '../../../lib/api';

export default function ActiveGamePage() {
  const router = useRouter();
  const { user, isInitialized, initialize, refreshBalance } = useAuthStore();
  const {
    socket, currentSession, myCard, cardNumber, gameStatus, countdown,
    totalPlayers, prizePool, winnerPrize, winner, autoMark,
    chatMessages, resetGame, joinedGame,
  } = useGameStore();

  const [chatInput, setChatInput] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [restoring, setRestoring] = useState(true);

  useSocket();

  useEffect(() => { initialize(); }, []);

  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
  }, [isInitialized, user]);

  useEffect(() => {
    if (!isInitialized || !user) return;
    if (currentSession) {
      setRestoring(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/rooms/my-active');
        if (cancelled) return;
        if (res.data.success && res.data.data) {
          joinedGame({ ...res.data.data, rejoined: true });
          setRestoring(false);
        } else {
          router.push('/rooms');
        }
      } catch {
        if (!cancelled) router.push('/rooms');
      }
    })();

    return () => { cancelled = true; };
  }, [isInitialized, user, currentSession]);

  useEffect(() => {
    if (socket && currentSession) {
      socket.emit('rejoin_session', { session_id: currentSession });
    }
  }, [socket, currentSession]);

  useEffect(() => {
    if (!socket) return;
    const clearClaim = () => setClaiming(false);
    socket.on('bingo_rejected', clearClaim);
    socket.on('game_over', clearClaim);
    return () => {
      socket.off('bingo_rejected', clearClaim);
      socket.off('game_over', clearClaim);
    };
  }, [socket]);

  const handleClaimBingo = () => {
    if (!socket || !currentSession || claiming) return;
    setClaiming(true);
    socket.emit('claim_bingo', { session_id: currentSession });
    setTimeout(() => setClaiming(false), 5000);
  };

  const handleLeave = () => {
    if (socket && currentSession) {
      socket.emit('leave_room', { session_id: currentSession });
    }
    resetGame();
    refreshBalance();
    router.push('/rooms');
  };

  const handleToggleAutoMark = () => {
    const next = !autoMark;
    if (socket && currentSession) {
      socket.emit('toggle_auto_mark', { session_id: currentSession, enabled: next });
    }
    useGameStore.setState({ autoMark: next });
  };

  const sendChat = () => {
    if (!chatInput.trim() || !socket || !currentSession) return;
    socket.emit('room_chat', { session_id: currentSession, message: chatInput.trim() });
    setChatInput('');
  };

  if (!isInitialized || !user || restoring || !currentSession) return <PageLoader />;

  const statusLabel = {
    waiting: '⏳ Waiting for players...',
    starting: `🎯 Starting in ${countdown}s`,
    active: '🎮 Game in progress!',
    completed: '✅ Game over',
  }[gameStatus] || '...';

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Game over overlay (winner or no-winner refund) */}
      <AnimatePresence>
        {(winner || gameStatus === 'completed') && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.7, y: 40 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: 'spring', duration: 0.5 }}
              className="bg-navy-800 border-2 border-gold-500 rounded-3xl p-8 text-center max-w-md w-full shadow-gold-lg"
            >
              {winner ? (
                <>
                  <div className="text-7xl mb-4">🏆</div>
                  <h2 className="text-4xl font-black text-gold-gradient mb-3">
                    {winner.player_id === user.player_id ? 'YOU WON!' : 'Game Over!'}
                  </h2>
                  <p className="text-white text-lg mb-1">
                    <span className="font-bold text-gold-300">{winner.name}</span> wins
                    with <span className="text-gold-400 font-bold capitalize">{winner.pattern}</span>!
                  </p>
                  <p className="text-4xl font-black text-gold-400 my-4">
                    {parseFloat(winner.prize || 0).toFixed(2)} ETB
                  </p>
                  {winner.player_id === user.player_id && (
                    <p className="text-green-400 text-sm mb-4">🎉 Prize credited to your wallet!</p>
                  )}
                </>
              ) : (
                <>
                  <div className="text-7xl mb-4">🎱</div>
                  <h2 className="text-3xl font-black text-white mb-3">Game Ended</h2>
                  <p className="text-gray-300 text-sm mb-6">
                    All 75 numbers were called with no winner. Your entry fee has been refunded to your wallet.
                  </p>
                </>
              )}
              <button onClick={handleLeave} className="btn-primary w-full text-lg py-3">
                Return to Rooms
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-black text-white">{statusLabel}</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Session: {String(currentSession).slice(0, 8)}…
              {cardNumber && (
                <span className="ml-3 bg-gold-500/20 text-gold-400 border border-gold-500/40 px-2 py-0.5 rounded-full font-bold">
                  Card #{cardNumber}
                </span>
              )}
            </p>
          </div>
          <button onClick={handleLeave}
            className="flex items-center gap-2 btn-secondary text-sm py-2 px-4">
            <FaArrowLeft size={12} /> Leave Room
          </button>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="card py-3 text-center">
            <FaUsers className="text-blue-400 mx-auto mb-1" size={16} />
            <p className="text-white font-bold text-xl">{totalPlayers}</p>
            <p className="text-xs text-gray-500">Players</p>
          </div>
          <div className="card py-3 text-center">
            <FaTrophy className="text-gold-400 mx-auto mb-1" size={16} />
            <p className="text-gold-400 font-bold text-xl">{parseFloat(winnerPrize || 0).toFixed(0)}</p>
            <p className="text-xs text-gray-500">Prize ETB</p>
          </div>
          <div className="card py-3 text-center">
            <div className={`w-3 h-3 rounded-full mx-auto mb-1 ${gameStatus === 'active' ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
            <p className="text-white font-bold text-sm capitalize">{gameStatus || '—'}</p>
            <p className="text-xs text-gray-500">Status</p>
          </div>
        </div>

        {/* Big countdown */}
        {gameStatus === 'starting' && countdown > 0 && (
          <motion.div
            className="text-center py-6 mb-6"
            key={countdown}
            initial={{ scale: 1.3, opacity: 0.5 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <p className="text-gray-400 mb-2">Game starting in</p>
            <p className="text-9xl font-black text-gold-gradient leading-none">{countdown}</p>
            <p className="text-gray-500 text-sm mt-2">Get ready!</p>
          </motion.div>
        )}

        {/* Main area: number display + card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left column: number display + controls */}
          <div className="space-y-4">
            <NumberDisplay />

            {/* Controls — only when active */}
            {gameStatus === 'active' && (
              <>
                {/* Auto-mark toggle */}
                <div className="card flex items-center justify-between py-3">
                  <div>
                    <p className="text-sm font-medium text-white">Auto Mark</p>
                    <p className="text-xs text-gray-500">Numbers marked automatically</p>
                  </div>
                  <button onClick={handleToggleAutoMark}>
                    {autoMark
                      ? <FaToggleOn className="text-gold-400" size={30} />
                      : <FaToggleOff className="text-gray-600" size={30} />}
                  </button>
                </div>

                {/* BINGO button */}
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  onClick={handleClaimBingo}
                  disabled={claiming}
                  className="w-full py-5 rounded-2xl font-black text-2xl text-navy-950
                             bg-gold-gradient shadow-gold-lg hover:shadow-gold
                             transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {claiming ? '✅ Validating...' : '🎉 BINGO!'}
                </motion.button>
                <p className="text-center text-xs text-gray-600">
                  Server validates all claims. Only press when you have a complete line.
                </p>
              </>
            )}

            {/* Chat */}
            <div className="card">
              <button
                onClick={() => setShowChat(!showChat)}
                className="flex items-center justify-between w-full text-sm text-gray-400 hover:text-white"
              >
                <span className="flex items-center gap-2"><FaComments /> Room Chat</span>
                <span>{showChat ? '▲' : '▼'}</span>
              </button>

              {showChat && (
                <div className="mt-3">
                  <div className="h-28 overflow-y-auto space-y-1 mb-2 pr-1">
                    {chatMessages.length === 0
                      ? <p className="text-gray-600 text-xs text-center pt-8">No messages yet</p>
                      : chatMessages.map((m, i) => (
                        <p key={i} className="text-xs">
                          <span className="text-gold-400 font-semibold">{m.player_id}: </span>
                          <span className="text-gray-300">{m.message}</span>
                        </p>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                      placeholder="Say something…"
                      className="input-field flex-1 py-2 text-sm"
                      maxLength={200}
                    />
                    <button onClick={sendChat} className="btn-primary py-2 px-3 text-sm">Send</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Bingo card */}
          <div className="lg:col-span-2">
            {myCard ? (
              <div className="card">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-white">
                    Your Bingo Card {cardNumber && <span className="text-gold-400">#{cardNumber}</span>}
                  </h2>
                  <span className="text-xs text-gray-500 bg-green-900/40 text-green-400 px-2 py-1 rounded-full">
                    Centre = FREE space
                  </span>
                </div>
                <BingoCard card={myCard} sessionId={currentSession} />
              </div>
            ) : (
              <div className="card flex items-center justify-center min-h-64">
                <p className="text-gray-500">Waiting for your card…</p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
