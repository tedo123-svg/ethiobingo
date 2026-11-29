'use client';
import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import useGameStore from '../../../store/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import api from '../../../lib/api';

// Tier color configs
const tierBorder = {
  bronze:  'border-amber-600',
  silver:  'border-gray-400',
  gold:    'border-yellow-400',
  diamond: 'border-cyan-400',
};
const tierGlow = {
  bronze:  'shadow-[0_0_20px_rgba(180,83,9,0.4)]',
  silver:  'shadow-[0_0_20px_rgba(156,163,175,0.4)]',
  gold:    'shadow-gold',
  diamond: 'shadow-[0_0_20px_rgba(6,182,212,0.4)]',
};

function CardGrid({ roomId, roomName, roomTier, entryFee }) {
  const router = useRouter();
  const { user, balance, refreshBalance } = useAuthStore();
  const { socket } = useGameStore();
  const [takenCards, setTakenCards] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [joining, setJoining] = useState(false);

  useSocket();

  // Load taken cards for the current session
  useEffect(() => {
    const fetchTaken = async () => {
      try {
        const res = await api.get(`/rooms/${roomId}/taken-cards`);
        if (res.data.success) {
          setTakenCards(new Set(res.data.data));
        }
      } catch {
        // If endpoint doesn't exist yet, start with empty set
      }
    };
    if (roomId) fetchTaken();
  }, [roomId]);

  const handleConfirm = () => {
    if (!selected) { toast.error('Please select a card first'); return; }
    if (!socket) { toast.error('Connecting to server…'); return; }
    if (parseFloat(balance) < parseFloat(entryFee)) {
      toast.error(`Insufficient balance. Need ${entryFee} ETB.`);
      return;
    }

    setJoining(true);

    let timeoutId;
    const cleanup = () => {
      clearTimeout(timeoutId);
      socket.off('joined_game', onJoined);
      socket.off('error', onError);
    };

    const onJoined = () => {
      cleanup();
      setJoining(false);
      router.push('/game/active');
    };

    const onError = (data) => {
      cleanup();
      setJoining(false);
      if (data?.message?.includes('already taken')) {
        setTakenCards(prev => new Set([...prev, selected]));
        setSelected(null);
      }
    };

    socket.once('joined_game', onJoined);
    socket.once('error', onError);

    timeoutId = setTimeout(() => {
      cleanup();
      setJoining(false);
      toast.error('Request timed out. Please try again.');
    }, 8000);

    socket.emit('join_room', { room_id: roomId, card_number: selected });
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-8">
          <button onClick={() => router.push('/rooms')}
            className="text-gray-500 hover:text-white text-sm mb-4 flex items-center gap-1 transition-colors">
            ← Back to Rooms
          </button>
          <h1 className="text-3xl font-black text-white">Choose Your Card</h1>
          <p className="text-gray-400 mt-1">
            Joining <span className="text-gold-400 font-bold">{roomName}</span> · Entry fee:{' '}
            <span className="text-gold-400 font-bold">{entryFee} ETB</span>
          </p>
        </div>

        {/* Info bar */}
        <div className={`card-gold border ${tierBorder[roomTier] || 'border-gold-500/30'} ${tierGlow[roomTier] || ''} flex flex-wrap items-center justify-between gap-4 mb-8`}>
          <div className="flex items-center gap-6">
            <div>
              <p className="text-xs text-gray-400">Your Balance</p>
              <p className="text-xl font-black text-gold-400">{parseFloat(balance || 0).toFixed(2)} ETB</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Entry Fee</p>
              <p className="text-xl font-black text-white">{entryFee} ETB</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Selected Card</p>
              <p className="text-xl font-black text-green-400">
                {selected ? `#${selected}` : '—'}
              </p>
            </div>
          </div>
          <button
            onClick={handleConfirm}
            disabled={!selected || joining}
            className="btn-primary px-8 disabled:opacity-40"
          >
            {joining ? 'Joining…' : selected ? `Confirm Card #${selected}` : 'Select a Card'}
          </button>
        </div>

        {/* Legend */}
        <div className="flex gap-4 mb-5 flex-wrap">
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-navy-900 border border-navy-600" /> Available
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-gold-500" /> Your Selection
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-red-900/70 border border-red-700/50" /> Taken
          </div>
        </div>

        {/* Card grid 1–80 */}
        <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2">
          {Array.from({ length: 80 }, (_, i) => i + 1).map((num) => {
            const isTaken = takenCards.has(num);
            const isSelected = selected === num;

            return (
              <motion.button
                key={num}
                whileTap={!isTaken ? { scale: 0.85 } : {}}
                whileHover={!isTaken ? { scale: 1.1 } : {}}
                onClick={() => {
                  if (isTaken) {
                    toast.error(`Card #${num} is already taken`);
                    return;
                  }
                  setSelected(num);
                }}
                className={`
                  aspect-square rounded-xl flex items-center justify-center
                  font-bold text-sm transition-all duration-150 select-none
                  ${isTaken
                    ? 'bg-red-900/40 border border-red-800/50 text-red-700 cursor-not-allowed'
                    : isSelected
                    ? 'bg-gold-gradient text-navy-950 shadow-gold cursor-pointer'
                    : 'bg-navy-900 border border-navy-700 text-gray-300 hover:border-gold-500/60 hover:text-white cursor-pointer'
                  }
                `}
              >
                {num}
              </motion.button>
            );
          })}
        </div>

        <p className="text-center text-xs text-gray-600 mt-6">
          Each card has a unique set of random numbers. The card number is your personal identifier in this game.
        </p>
      </main>
    </div>
  );
}

function SelectCardPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isInitialized, initialize } = useAuthStore();

  const roomId   = searchParams.get('roomId');
  const roomName = searchParams.get('name') || 'Bingo Room';
  const roomTier = searchParams.get('tier') || 'bronze';
  const entryFee = searchParams.get('fee') || '0';

  useEffect(() => { initialize(); }, []);

  useEffect(() => {
    if (!isInitialized) return;
    if (!user) { router.push('/login'); return; }

    // Block admins
    if (['admin', 'superadmin'].includes(user.role)) {
      toast.error('Administrators cannot play games.');
      router.push('/admin');
      return;
    }

    if (!roomId) { router.push('/rooms'); }
  }, [isInitialized, user, roomId]);

  if (!isInitialized || !user) return <PageLoader />;

  return (
    <CardGrid
      roomId={roomId}
      roomName={roomName}
      roomTier={roomTier}
      entryFee={entryFee}
    />
  );
}

export default function SelectCardPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <SelectCardPageInner />
    </Suspense>
  );
}
