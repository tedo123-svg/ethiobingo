'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { FaShieldAlt, FaGamepad } from 'react-icons/fa';
import useAuthStore from '../../store/authStore';
import useGameStore from '../../store/gameStore';
import { useSocket } from '../../hooks/useSocket';
import Navbar from '../../components/layout/Navbar';
import RoomCard from '../../components/game/RoomCard';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';

export default function RoomsPage() {
  const router = useRouter();
  const { user, isInitialized, initialize, balance } = useAuthStore();
  const { joinedGame } = useGameStore();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeGame, setActiveGame] = useState(null);
  const [rejoining, setRejoining] = useState(false);

  useSocket();

  useEffect(() => { initialize(); }, []);

  useEffect(() => {
    if (!isInitialized) return;
    if (!user) { router.push('/login'); return; }
    loadRooms();
    checkActiveGame();
  }, [isInitialized, user]);

  const checkActiveGame = async () => {
    try {
      const res = await api.get('/rooms/my-active');
      if (res.data.success && res.data.data) {
        setActiveGame(res.data.data);
      }
    } catch {}
  };

  const handleRejoin = async () => {
    if (!activeGame || rejoining) return;
    setRejoining(true);
    try {
      joinedGame({ ...activeGame, rejoined: true });
      router.push('/game/active');
    } catch {
      toast.error('Failed to rejoin game');
      setRejoining(false);
    }
  };

  const loadRooms = async () => {
    try {
      const res = await api.get('/rooms');
      if (res.data.success) setRooms(res.data.data);
    } catch {
      toast.error('Failed to load rooms');
    } finally {
      setLoading(false);
    }
  };

  // Send admin straight to their dashboard — they cannot play
  const isAdmin = user && ['admin', 'superadmin'].includes(user.role);

  const handleJoin = (room) => {
    if (isAdmin) {
      toast.error('Administrators cannot play games.');
      return;
    }
    if (parseFloat(balance) < parseFloat(room.entry_fee)) {
      toast.error(`Insufficient balance. You need ${room.entry_fee} ETB.`);
      return;
    }
    // Go to card-selection page, pass room details as query params
    router.push(
      `/rooms/select-card?roomId=${room.id}&name=${encodeURIComponent(room.name)}&tier=${room.tier}&fee=${room.entry_fee}`
    );
  };

  if (!isInitialized || !user) return <PageLoader />;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Admin banner */}
        {isAdmin && (
          <div className="mb-6 bg-red-950/40 border border-red-800/50 rounded-2xl p-4 flex items-center gap-3">
            <FaShieldAlt className="text-red-400 flex-shrink-0" size={20} />
            <div>
              <p className="text-red-300 font-bold">Admin Account</p>
              <p className="text-red-400/80 text-sm">
                Administrators are not permitted to play games. Use the{' '}
                <Link href="/admin" className="text-gold-400 hover:underline">Admin Dashboard</Link> to manage the platform.
              </p>
            </div>
          </div>
        )}

        {/* Rejoin active game banner */}
        {activeGame && !isAdmin && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 bg-green-950/40 border border-green-600/50 rounded-2xl p-4 flex items-center justify-between gap-4 flex-wrap"
          >
            <div className="flex items-center gap-3">
              <FaGamepad className="text-green-400 flex-shrink-0" size={22} />
              <div>
                <p className="text-green-300 font-bold">You have an active game!</p>
                <p className="text-green-400/80 text-sm">
                  {activeGame.room_name} · Card #{activeGame.card_number} · {activeGame.status}
                </p>
              </div>
            </div>
            <button
              onClick={handleRejoin}
              disabled={rejoining}
              className="btn-primary py-2 px-5 text-sm whitespace-nowrap"
            >
              {rejoining ? 'Rejoining...' : '▶ Rejoin Game'}
            </button>
          </motion.div>
        )}

        <div className="mb-8">
          <h1 className="text-3xl font-black text-white mb-2">Game Rooms</h1>
          <p className="text-gray-400">
            Pick a room, choose your card number (1–80), pay the entry fee and play.
            85% of the prize pool goes to the winner.
          </p>
        </div>

        {/* Balance reminder — only for players */}
        {!isAdmin && (
          <div className="card-gold mb-6 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="text-gold-400 text-2xl">💰</div>
              <div>
                <p className="text-sm text-gray-400">Your Balance</p>
                <p className="text-2xl font-black text-gold-400">{parseFloat(balance || 0).toFixed(2)} ETB</p>
              </div>
            </div>
            <Link href="/wallet" className="btn-secondary text-sm py-2">Top Up Balance</Link>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-20"><PageLoader /></div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {rooms.map((room, i) => (
              <motion.div
                key={room.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
              >
                <RoomCard
                  room={room}
                  onJoin={handleJoin}
                  isJoining={false}
                  disabled={isAdmin}
                />
              </motion.div>
            ))}
          </div>
        )}

        {/* How it works */}
        <div className="mt-12 card">
          <h2 className="text-lg font-bold text-white mb-4">How to Play</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[
              { step: '1', title: 'Pick a Room', desc: 'Choose based on your preferred entry fee' },
              { step: '2', title: 'Choose Card #', desc: 'Pick any number from 1 to 80' },
              { step: '3', title: 'Mark Numbers', desc: 'Numbers called automatically every few seconds' },
              { step: '4', title: 'Shout BINGO!', desc: 'Complete a line and claim your prize' },
            ].map((s) => (
              <div key={s.step} className="text-center">
                <div className="w-10 h-10 bg-gold-gradient rounded-full flex items-center justify-center text-navy-950 font-black text-lg mx-auto mb-2">
                  {s.step}
                </div>
                <h3 className="font-bold text-white text-sm mb-1">{s.title}</h3>
                <p className="text-gray-500 text-xs">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
