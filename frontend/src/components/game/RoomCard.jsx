'use client';
import { motion } from 'framer-motion';
import { FaUsers, FaTrophy, FaClock, FaCoins } from 'react-icons/fa';
import clsx from 'clsx';
import { useLanguage } from '../../lib/LanguageContext';

const tierConfig = {
  bronze:  { badge: 'badge-bronze', border: 'border-amber-700/50',  glow: 'shadow-[0_0_20px_rgba(180,83,9,0.3)]'  },
  silver:  { badge: 'badge-silver', border: 'border-gray-500/50',   glow: 'shadow-[0_0_20px_rgba(107,114,128,0.3)]' },
  gold:    { badge: 'badge-gold',   border: 'border-yellow-500/60', glow: 'shadow-gold' },
  diamond: { badge: 'badge-diamond',border: 'border-cyan-500/60',   glow: 'shadow-[0_0_20px_rgba(6,182,212,0.3)]' },
};

export default function RoomCard({ room, onJoin, isJoining, disabled, onWatch }) {
  const { t } = useLanguage();
  const config = tierConfig[room.tier] || tierConfig.bronze;
  const prizePool = room.total_prize_pool || 0;
  const currentPlayers = room.current_players || 0;
  const fillPct = room.max_players > 0 ? (currentPlayers / room.max_players) * 100 : 0;
  const commission = room.platform_commission_percent || 15;
  const winnerPct = 100 - commission;
  const isLive = room.session_status === 'active';

  return (
    <motion.div
      whileHover={{ y: -4, scale: 1.01 }}
      transition={{ duration: 0.2 }}
      onClick={() => { if (!isJoining && !disabled && onJoin) onJoin(room); }}
      className={clsx(
        'bg-navy-800 border rounded-2xl p-6 cursor-pointer transition-all duration-300',
        config.border, config.glow
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className={clsx('tier-badge', config.badge)}>
              {room.tier}
            </span>
            {room.session_status === 'active' && (
              <span className="flex items-center gap-1 text-xs text-green-400">
                <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                {t('nav.liveBadge')}
              </span>
            )}
          </div>
          <h3 className="text-xl font-bold text-white">{room.name}</h3>
          <p className="text-sm text-gray-400 mt-1">{room.description}</p>
        </div>

        <div className="text-right">
          <div className="text-2xl font-black text-gold-400">{room.entry_fee}</div>
          <div className="text-xs text-gray-400">{t('gamesHub.etbEntry')}</div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-navy-900 rounded-xl p-3">
          <div className="flex items-center gap-1 text-gray-400 text-xs mb-1">
            <FaUsers size={10} /> {t('rooms.players')}
          </div>
          <div className="text-white font-bold">
            {currentPlayers} <span className="text-gray-500 font-normal text-xs">/ {room.max_players}</span>
          </div>
        </div>
        <div className="bg-navy-900 rounded-xl p-3">
          <div className="flex items-center gap-1 text-gray-400 text-xs mb-1">
            <FaTrophy size={10} /> {t('gamesHub.prizePool')}
          </div>
          <div className="text-gold-400 font-bold">{parseFloat(prizePool).toFixed(0)} {t('etb')}</div>
        </div>
        <div className="bg-navy-900 rounded-xl p-3">
          <div className="flex items-center gap-1 text-gray-400 text-xs mb-1">
            <FaClock size={10} /> {t('gamesHub.interval')}
          </div>
          <div className="text-white font-bold">{room.number_call_interval_seconds}s</div>
        </div>
        <div className="bg-navy-900 rounded-xl p-3">
          <div className="flex items-center gap-1 text-gray-400 text-xs mb-1">
            <FaCoins size={10} /> {t('gamesHub.winnerGets')}
          </div>
          <div className="text-green-400 font-bold">{winnerPct}%</div>
        </div>
      </div>

      {/* Player fill bar */}
      <div className="mb-4">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>{t('gamesHub.roomFill')}</span>
          <span>{Math.round(fillPct)}%</span>
        </div>
        <div className="w-full bg-navy-900 rounded-full h-1.5">
          <div
            className="bg-gold-gradient h-1.5 rounded-full transition-all duration-500"
            style={{ width: `${fillPct}%` }}
          />
        </div>
      </div>

      {/* Prize info */}
      <p className="text-xs text-gray-500 mb-4">
        {t('gamesHub.platformCommission')}: {commission}% · {t('gamesHub.winnerReceives')} {winnerPct}% {t('gamesHub.ofPool')}
      </p>

      {/* Buttons */}
      <div className="flex gap-2">
        <button
          onClick={(e) => { e.stopPropagation(); onJoin(room); }}
          disabled={isJoining || disabled}
          className={`btn-primary flex-1 ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
        >
          {disabled ? `🚫 ${t('gamesHub.adminsCannotPlay')}` : isJoining ? t('loading') : `${t('gamesHub.join')} – ${room.entry_fee} ${t('etb')}`}
        </button>
        {isLive && onWatch && (
          <button
            onClick={(e) => { e.stopPropagation(); onWatch(room); }}
            className="btn-secondary px-3 text-sm whitespace-nowrap"
            title={t('gamesHub.watch')}
          >
            👁 {t('gamesHub.watch')}
          </button>
        )}
      </div>
    </motion.div>
  );
}

