'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { FaSearch, FaTh, FaArrowRight, FaClock, FaGamepad } from 'react-icons/fa';
import RoomCard from './RoomCard';
import { useLanguage } from '../../lib/LanguageContext';

export default function GamesShowcase({
  rooms = [],
  kenoInfo = null,
  onJoinRoom,
  onWatchRoom,
  loading = false,
  noRoomsText = 'No active rooms available',
}) {
  const { t } = useLanguage();
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');

  const CATEGORIES = [
    { id: 'all', label: t('gamesHub.all') },
    { id: 'keno', label: t('gamesHub.fastKeno') },
    { id: 'bingo', label: t('gamesHub.bingo') },
    { id: 'live', label: t('gamesHub.liveNow') },
  ];

  const q = search.trim().toLowerCase();

  const showKeno = useMemo(() => {
    if (category === 'bingo') return false;
    if (!q) return true;
    return 'fastkeno keno 1-80 live'.includes(q);
  }, [category, q]);

  const filteredRooms = useMemo(() => {
    if (category === 'keno') return [];
    return rooms.filter((r) => {
      if (category === 'live' && r.session_status !== 'active') return false;
      if (!q) return true;
      return (
        r.name?.toLowerCase().includes(q) ||
        r.tier?.toLowerCase().includes(q) ||
        String(r.entry_fee).includes(q)
      );
    });
  }, [rooms, category, q]);

  return (
    <section id="games" className="mb-8">
      {/* Category filter + search bar matching dark gaming lobby */}
      <div className="bg-[#0e1726] border border-[#1f2e42] rounded-2xl px-4 py-3 mb-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-gold-400 mr-2">
            <FaGamepad size={13} /> {t('nav.games')}
          </span>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                category === cat.id
                  ? 'bg-[#49b675] text-white shadow-[0_0_12px_rgba(73,182,117,0.35)]'
                  : 'text-gray-400 hover:text-white hover:bg-[#162338]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={12} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('gamesHub.searchPlaceholder')}
            className="w-full bg-[#09101b] border border-[#223248] focus:border-[#49b675] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none"
          />
        </div>
      </div>

      {/* FastKeno featured clickable game card */}
      {showKeno && (
        <Link
          href="/keno"
          className="group block rounded-2xl overflow-hidden border border-[#2c5243] hover:border-[#49b675] transition-all mb-4 shadow-xl"
          style={{
            background:
              'radial-gradient(ellipse 75% 90% at 50% 15%, rgba(45, 165, 102, 0.42), rgba(10, 19, 21, 0.98) 72%), #0b1416',
          }}
        >
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
              <div className="relative flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-[#0b1517]/70 border border-[#24473a] overflow-hidden flex-shrink-0">
                <div className="text-xl sm:text-2xl font-black italic tracking-tight leading-none select-none flex items-center">
                  <span className="bg-gradient-to-b from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">
                    FAST
                  </span>
                  <span className="text-[#52c97e] ml-0.5">KENO</span>
                </div>
                <div className="mt-2 w-12 h-12 rounded-full flex items-center justify-center text-white font-black text-lg relative bg-[radial-gradient(circle_at_30%_28%,#6ee7a0,#15803d_65%,#052e16)] shadow-[0_6px_18px_rgba(73,182,117,0.45)] border border-emerald-300/40">
                  <span className="absolute top-1.5 left-2.5 w-3 h-1.5 rounded-full bg-white/35 pointer-events-none" />
                  80
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#49b675]/20 text-[#6ee7a0] border border-[#49b675]/40">
                    FASTKENO
                  </span>
                  <span className="flex items-center gap-1 text-xs text-[#52c97e] font-semibold">
                    <span className="w-2 h-2 bg-[#49b675] rounded-full animate-pulse" />
                    {t('gamesHub.live1Min')}
                  </span>
                  {kenoInfo?.currentRound && (
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <FaClock size={10} /> {t('gamesHub.round')} #{kenoInfo.currentRound.round_number}
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-black text-white">{t('dashboard.kenoGuideTitle')}</h3>
                <p className="text-sm text-gray-300 mt-0.5">
                  {t('gamesHub.kenoDesc')}
                </p>
              </div>
            </div>

            <span className="px-6 py-2.5 rounded-xl bg-[#49b675] group-hover:bg-[#3ca366] text-white font-black text-sm flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_4px_16px_rgba(73,182,117,0.35)] transition-colors">
              <FaTh size={14} /> {t('gamesHub.playKeno')} <FaArrowRight size={12} />
            </span>
          </div>
        </Link>
      )}

      {/* Bingo Rooms Grid */}
      {category !== 'keno' && (
        loading && rooms.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="card h-56 animate-pulse bg-navy-800/60" />
            ))}
          </div>
        ) : filteredRooms.length === 0 ? (
          !showKeno && (
            <div className="card text-center py-8 text-gray-400">
              {noRoomsText}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                onJoin={onJoinRoom}
                onWatch={onWatchRoom}
                isJoining={false}
                disabled={false}
              />
            ))}
          </div>
        )
      )}
    </section>
  );
}
