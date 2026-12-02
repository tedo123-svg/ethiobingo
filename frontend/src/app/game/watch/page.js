'use client';
import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { FaUsers, FaTrophy, FaArrowLeft } from 'react-icons/fa';
import useAuthStore from '../../../store/authStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import NumberDisplay from '../../../components/game/NumberDisplay';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import useGameStore from '../../../store/gameStore';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../../../lib/config';
import toast from 'react-hot-toast';

function WatchPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('sessionId');
  const { user, isInitialized, initialize, token } = useAuthStore();

  const [calledNumbers, setCalledNumbers] = useState([]);
  const [currentNumber, setCurrentNumber] = useState(null);
  const [gameStatus, setGameStatus] = useState('waiting');
  const [totalPlayers, setTotalPlayers] = useState(0);
  const [winnerPrize, setWinnerPrize] = useState(0);
  const [winner, setWinner] = useState(null);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
  }, [isInitialized, user]);

  // Connect as spectator
  useEffect(() => {
    if (!token || !sessionId) return;

    const socket = io(getSocketUrl(), {
      auth: { token },
      transports: ['polling', 'websocket'],
      reconnection: true,
    });

    socket.on('connect', () => {
      socket.emit('spectate_session', { session_id: sessionId });
    });

    socket.on('session_state', (data) => {
      setCalledNumbers(data.called_numbers || []);
      setCurrentNumber(data.current_number || null);
      setGameStatus(data.status || 'waiting');
      setTotalPlayers(data.total_players || 0);
      setWinnerPrize(data.winner_prize || 0);
    });

    socket.on('number_called', (data) => {
      setCurrentNumber(data.number);
      setCalledNumbers(data.called_numbers || []);
    });

    socket.on('room_update', (data) => {
      setTotalPlayers(data.total_players || 0);
      setWinnerPrize(data.winner_prize || 0);
    });

    socket.on('game_starting', (data) => {
      setGameStatus('starting');
      setCountdown(data.countdown_seconds || 30);
    });

    socket.on('countdown', (data) => setCountdown(data.remaining));

    socket.on('game_started', () => setGameStatus('active'));

    socket.on('game_over', (data) => {
      setGameStatus('completed');
      setWinner(data.winner);
      if (data.winner) toast.success(`🏆 ${data.winner.name} won ${data.winner.prize} ETB!`, { duration: 8000 });
    });

    return () => { socket.disconnect(); };
  }, [token, sessionId]);

  if (!isInitialized || !user) return <PageLoader />;

  const colColors = { B: 'from-blue-600 to-blue-800', I: 'from-purple-600 to-purple-800', N: 'from-green-600 to-green-800', G: 'from-amber-500 to-amber-700', O: 'from-red-600 to-red-800' };
  const getColumn = (n) => n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O';
  const recent = [...calledNumbers].reverse().slice(0, 15);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <button onClick={() => router.push('/rooms')} className="text-gray-500 hover:text-white text-sm flex items-center gap-1 mb-2">
              <FaArrowLeft size={12} /> Back to Rooms
            </button>
            <h1 className="text-2xl font-black text-white">👁 Spectator Mode</h1>
            <p className="text-xs text-gray-500">You are watching — not playing</p>
          </div>
          <div className={`px-3 py-1 rounded-full text-sm font-bold ${gameStatus === 'active' ? 'bg-green-900/50 text-green-400' : gameStatus === 'completed' ? 'bg-gray-700 text-gray-400' : 'bg-yellow-900/50 text-yellow-400'}`}>
            {gameStatus === 'active' ? '🟢 LIVE' : gameStatus === 'completed' ? '✅ Ended' : '⏳ Waiting'}
          </div>
        </div>

        {/* Stats */}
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
            <p className="text-white font-bold text-xl">{calledNumbers.length}</p>
            <p className="text-xs text-gray-500">/ 75 called</p>
          </div>
        </div>

        {/* Countdown */}
        {gameStatus === 'starting' && countdown > 0 && (
          <motion.div className="text-center py-6 mb-6" key={countdown}
            initial={{ scale: 1.3, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3 }}>
            <p className="text-gray-400 mb-2">Game starting in</p>
            <p className="text-9xl font-black text-gold-gradient leading-none">{countdown}</p>
          </motion.div>
        )}

        {/* Winner overlay */}
        <AnimatePresence>
          {(winner || gameStatus === 'completed') && (
            <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}
              className="mb-6 bg-gold-500/10 border border-gold-500/40 rounded-2xl p-6 text-center">
              {winner ? (
                <>
                  <div className="text-5xl mb-2">🏆</div>
                  <p className="text-2xl font-black text-gold-400">{winner.name} won!</p>
                  <p className="text-white mt-1">{parseFloat(winner.prize).toFixed(2)} ETB · <span className="capitalize">{winner.pattern?.replace('_', ' ')}</span></p>
                </>
              ) : (
                <>
                  <div className="text-5xl mb-2">🎱</div>
                  <p className="text-xl font-black text-white">No winner — game ended</p>
                </>
              )}
              <button onClick={() => router.push('/rooms')} className="btn-primary mt-4 px-8">Back to Rooms</button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Current number */}
        <div className="card text-center mb-6">
          <p className="text-sm text-gray-400 font-medium mb-3 uppercase tracking-wider">Current Number</p>
          <div className="flex justify-center mb-4">
            {currentNumber ? (
              <motion.div key={currentNumber}
                initial={{ rotateY: 90, scale: 0.5, opacity: 0 }}
                animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                transition={{ duration: 0.2, type: 'spring', stiffness: 300 }}>
                <div className={`w-24 h-24 rounded-full flex flex-col items-center justify-center font-black shadow-gold-lg bg-gradient-to-br ${colColors[getColumn(currentNumber)]} border-4 border-gold-400`}>
                  <span className="text-white/70 text-xs">{getColumn(currentNumber)}</span>
                  <span className="text-white text-4xl leading-none">{currentNumber}</span>
                </div>
              </motion.div>
            ) : (
              <div className="w-24 h-24 rounded-full bg-navy-900 border-2 border-navy-600 flex items-center justify-center">
                <span className="text-gray-600 text-xs">Waiting…</span>
              </div>
            )}
          </div>

          {/* Progress bar */}
          <div className="w-full bg-navy-900 rounded-full h-2 mb-4">
            <div className="bg-gold-gradient h-2 rounded-full transition-all duration-500"
              style={{ width: `${(calledNumbers.length / 75) * 100}%` }} />
          </div>
          <p className="text-xs text-gray-500 mb-4">{calledNumbers.length} / 75 numbers called</p>

          {/* All called numbers grid */}
          {recent.length > 0 && (
            <div>
              <p className="text-xs text-gray-500 mb-3">Recent Numbers</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {recent.map((n, i) => (
                  <div key={`${n}-${i}`}
                    className={`w-10 h-10 rounded-full flex flex-col items-center justify-center font-black text-xs bg-gradient-to-br ${colColors[getColumn(n)]} ${i > 4 ? 'opacity-40' : ''}`}>
                    <span className="text-white/60 text-[8px]">{getColumn(n)}</span>
                    <span className="text-white leading-none">{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Full board of all called numbers */}
        <div className="card">
          <p className="text-sm text-gray-400 font-medium mb-4">All Called Numbers</p>
          <div className="grid grid-cols-15 gap-1" style={{ gridTemplateColumns: 'repeat(15, 1fr)' }}>
            {Array.from({ length: 75 }, (_, i) => i + 1).map(n => {
              const called = calledNumbers.includes(n);
              const col = getColumn(n);
              return (
                <div key={n} className={`aspect-square rounded flex items-center justify-center text-xs font-bold transition-all
                  ${called ? `bg-gradient-to-br ${colColors[col]} text-white shadow-sm` : 'bg-navy-900 text-gray-700'}`}>
                  {n}
                </div>
              );
            })}
          </div>
          <div className="flex gap-4 mt-3 flex-wrap justify-center">
            {['B','I','N','G','O'].map(c => (
              <span key={c} className={`text-xs font-bold bg-gradient-to-br ${colColors[c]} text-white px-2 py-0.5 rounded`}>{c}: {c==='B'?'1-15':c==='I'?'16-30':c==='N'?'31-45':c==='G'?'46-60':'61-75'}</span>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function WatchPage() {
  return <Suspense fallback={<PageLoader />}><WatchPageInner /></Suspense>;
}

