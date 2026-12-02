'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FaGamepad } from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import GamesShowcase from '../../components/game/GamesShowcase';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useLanguage } from '../../lib/LanguageContext';

export default function GamesHubPage() {
  const router = useRouter();
  const { user, balance, isInitialized, initialize, refreshBalance } = useAuthStore();
  const { t } = useLanguage();
  const [rooms, setRooms] = useState([]);
  const [kenoInfo, setKenoInfo] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (!isInitialized) return;
    if (!user) {
      router.push('/login');
      return;
    }
    if (['admin', 'superadmin'].includes(user.role)) {
      router.replace('/admin');
      return;
    }
    loadGames();
  }, [isInitialized, user?.id]);

  const loadGames = async () => {
    setLoading(true);
    try {
      const [roomsRes, kenoRes] = await Promise.all([
        api.get('/rooms'),
        api.get('/keno/state').catch(() => null),
      ]);
      if (roomsRes.data.success) setRooms(roomsRes.data.data || []);
      if (kenoRes?.data?.success) setKenoInfo(kenoRes.data.data);
      refreshBalance();
    } catch {
      toast.error('Failed to load games');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = (room) => {
    if (parseFloat(balance) < parseFloat(room.entry_fee)) {
      toast.error(`Insufficient balance. You need ${room.entry_fee} ETB.`);
      return;
    }
    router.push(`/rooms/select-card?roomId=${room.id}&name=${encodeURIComponent(room.name)}&tier=${room.tier}&fee=${room.entry_fee}`);
  };

  const handleWatchRoom = (room) => {
    if (!room.active_session_id) return;
    router.push(`/game/watch?sessionId=${room.active_session_id}`);
  };

  if (!isInitialized || !user) return <PageLoader />;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-black text-white flex items-center gap-3">
            <FaGamepad className="text-[#49b675]" /> {t('nav.games') || 'Games'}
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            Choose FastKeno or any Bingo room below — click a game to start playing right away.
          </p>
        </div>

        <GamesShowcase
          rooms={rooms}
          kenoInfo={kenoInfo}
          onJoinRoom={handleJoinRoom}
          onWatchRoom={handleWatchRoom}
          loading={loading}
          noRoomsText={t('dashboard.noRooms')}
        />
      </main>
    </div>
  );
}
