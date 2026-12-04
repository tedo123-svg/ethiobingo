'use client';
import { useEffect, useState, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import useGameStore from '../../../store/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import api from '../../../lib/api';
import { useLanguage } from '../../../lib/LanguageContext';

const MAX_CARDS = 3;
const CARD_NUMBERS = Array.from({ length: 200 }, (_, i) => i + 1);

const tierBorder = { bronze: 'border-amber-600', silver: 'border-gray-400', gold: 'border-yellow-400', diamond: 'border-cyan-400' };
const tierGlow   = { bronze: 'shadow-[0_0_20px_rgba(180,83,9,0.4)]', silver: 'shadow-[0_0_20px_rgba(156,163,175,0.4)]', gold: 'shadow-gold', diamond: 'shadow-[0_0_20px_rgba(6,182,212,0.4)]' };

function CardGrid({ roomId, roomName, roomTier, entryFee }) {
  const router = useRouter();
  const { balance, refreshBalance } = useAuthStore();
  const { socket, cardAdded } = useGameStore();
  const { t } = useLanguage();
  const [takenCards, setTakenCards] = useState(new Set());
  const [selectedCards, setSelectedCards] = useState([]); // array of card numbers
  const [joining, setJoining] = useState(false);
  const [pendingCard, setPendingCard] = useState(null); // card being added

  useSocket();

  useEffect(() => {
    const fetchTaken = async () => {
      try {
        const res = await api.get(`/rooms/${roomId}/taken-cards`);
        if (res.data.success) setTakenCards(new Set(res.data.data));
      } catch {}
    };
    if (roomId) fetchTaken();
  }, [roomId]);

  // Listen for card_added event (extra card confirmed)
  useEffect(() => {
    if (!socket) return;
    const onCardAdded = (data) => {
      cardAdded(data);
      refreshBalance();
      setPendingCard(null);
      toast.success(`Card #${data.new_card_number} added!`);
    };
    socket.on('card_added', onCardAdded);
    return () => socket.off('card_added', onCardAdded);
  }, [socket]);

  const totalCost = selectedCards.length * parseFloat(entryFee);
  const canAfford = parseFloat(balance) >= totalCost;

  const toggleCard = (num) => {
    if (takenCards.has(num)) { toast.error(`Card #${num} is already taken`); return; }
    setSelectedCards(prev => {
      if (prev.includes(num)) return prev.filter(n => n !== num);
      if (prev.length >= MAX_CARDS) { toast.error(`Maximum ${MAX_CARDS} cards per game`); return prev; }
      return [...prev, num];
    });
  };

  const handleConfirm = () => {
    if (selectedCards.length === 0) { toast.error('Please select at least one card'); return; }
    if (!socket) { toast.error('Connecting to server…'); return; }
    if (!canAfford) { toast.error(`Insufficient balance. Need ${totalCost.toFixed(2)} ETB.`); return; }

    setJoining(true);
    const [firstCard, ...extraCards] = selectedCards;

    let resolved = false;
    const cleanup = () => {
      clearTimeout(timeoutId);
      socket.off('joined_game', onJoined);
      socket.off('error', onError);
    };

    const onJoined = async () => {
      // Send extra cards in parallel instead of one by one
      const extraPromises = extraCards.map(cardNum => new Promise((resolve) => {
        setPendingCard(cardNum);
        const onAdded = () => { socket.off('card_added', onAdded); socket.off('error', onExtraErr); resolve(); };
        const onExtraErr = (d) => { socket.off('card_added', onAdded); socket.off('error', onExtraErr); resolve(); };
        socket.once('card_added', onAdded);
        socket.once('error', onExtraErr);
        socket.emit('join_room', { room_id: roomId, card_number: cardNum });
      }));
      await Promise.all(extraPromises);
      cleanup();
      resolved = true;
      setJoining(false);
      router.push('/game/active');
    };

    const onError = (data) => {
      if (resolved) return;
      cleanup();
      setJoining(false);
      if (data?.message?.includes('already taken')) {
        setTakenCards(prev => new Set([...prev, firstCard]));
        setSelectedCards(prev => prev.filter(n => n !== firstCard));
      }
      toast.error(data?.message || 'Failed to join');
    };

    socket.once('joined_game', onJoined);
    socket.once('error', onError);
    var timeoutId = setTimeout(() => { if (!resolved) { cleanup(); setJoining(false); toast.error('Request timed out. Please try again.'); }}, 25000);

    socket.emit('join_room', { room_id: roomId, card_number: firstCard });
  };

  const selectedOrderMap = useMemo(() => {
    const m = new Map();
    selectedCards.forEach((n, idx) => m.set(n, idx + 1));
    return m;
  }, [selectedCards]);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <button onClick={() => router.push('/rooms')}
            className="text-gray-500 hover:text-white text-sm mb-4 flex items-center gap-1 transition-colors">
            ← {t('back')}
          </button>
          <h1 className="text-3xl font-black text-white">{t('selectCard.title')}</h1>
          <p className="text-gray-400 mt-1">
            {t('selectCard.joining')} <span className="text-gold-400 font-bold">{roomName}</span> · {t('selectCard.entryFee')}:{' '}
            <span className="text-gold-400 font-bold">{entryFee} ETB</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Select up to {MAX_CARDS} cards · Each card costs {entryFee} ETB</p>
        </div>

        {/* Info bar */}
        <div className={`card-gold border ${tierBorder[roomTier] || 'border-gold-500/30'} ${tierGlow[roomTier] || ''} flex flex-wrap items-center justify-between gap-4 mb-6`}>
          <div className="flex items-center gap-6 flex-wrap">
            <div>
              <p className="text-xs text-gray-400">{t('selectCard.yourBalance')}</p>
              <p className="text-xl font-black text-gold-400">{parseFloat(balance || 0).toFixed(2)} ETB</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">{t('selectCard.entryFee')} × {selectedCards.length}</p>
              <p className="text-xl font-black text-white">{totalCost.toFixed(2)} ETB</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">{t('selectCard.selectedCard')}</p>
              <div className="flex gap-1 flex-wrap">
                {selectedCards.length === 0
                  ? <p className="text-xl font-black text-gray-500">—</p>
                  : selectedCards.map(n => (
                    <span key={n} className="bg-gold-500 text-navy-950 font-black text-sm px-2 py-1 rounded-lg">#{n}</span>
                  ))}
              </div>
            </div>
          </div>
          <button onClick={handleConfirm} disabled={selectedCards.length === 0 || joining || !canAfford}
            className="btn-primary px-8 disabled:opacity-40">
            {joining
              ? (pendingCard ? `Adding card #${pendingCard}…` : 'Joining…')
              : selectedCards.length === 0
              ? t('selectCard.noCardSelected')
              : `${t('selectCard.confirmCard')} (${selectedCards.length})`}
          </button>
        </div>

        {/* Legend */}
        <div className="flex gap-4 mb-5 flex-wrap">
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-navy-900 border border-navy-600" /> {t('selectCard.available')}
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-gold-500" /> {t('selectCard.yourSelection')}
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-5 h-5 rounded bg-red-900/70 border border-red-700/50" /> {t('selectCard.taken')}
          </div>
        </div>

        {/* Card grid */}
        <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2">
          {CARD_NUMBERS.map((num) => {
            const isTaken = takenCards.has(num);
            const selOrder = selectedOrderMap.get(num);
            const isSelected = selOrder !== undefined;
            return (
              <button
                key={num}
                type="button"
                onClick={() => toggleCard(num)}
                className={`aspect-square rounded-xl flex items-center justify-center font-bold text-sm transition-colors duration-100 select-none relative active:scale-95
                  ${isTaken
                    ? 'bg-red-900/40 border border-red-800/50 text-red-700 cursor-not-allowed'
                    : isSelected
                    ? 'bg-gold-gradient text-navy-950 ring-2 ring-gold-400 cursor-pointer'
                    : 'bg-navy-900 border border-navy-700 text-gray-300 hover:border-gold-500/60 hover:text-white cursor-pointer'}`}>
                {num}
                {isSelected && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-green-500 text-white text-xs rounded-full flex items-center justify-center font-black">
                    {selOrder}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="text-center text-xs text-gray-600 mt-6">
          Click to select/deselect · Maximum {MAX_CARDS} cards · Numbers badge shows selection order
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
    if (['admin', 'superadmin'].includes(user.role)) { toast.error('Administrators cannot play games.'); router.push('/admin'); return; }
    if (!roomId) router.push('/rooms');
  }, [isInitialized, user, roomId]);

  if (!isInitialized || !user) return <PageLoader />;
  return <CardGrid roomId={roomId} roomName={roomName} roomTier={roomTier} entryFee={entryFee} />;
}

export default function SelectCardPage() {
  return <Suspense fallback={<PageLoader />}><SelectCardPageInner /></Suspense>;
}

