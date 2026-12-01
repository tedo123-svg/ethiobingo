'use client';
import { useMemo } from 'react';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import useGameStore from '../../store/gameStore';
import { useLanguage } from '../../lib/LanguageContext';

const COLUMNS = ['B', 'I', 'N', 'G', 'O'];

const colColors = {
  B: 'bg-blue-600 text-white',
  I: 'bg-purple-600 text-white',
  N: 'bg-green-600 text-white',
  G: 'bg-amber-500 text-navy-950',
  O: 'bg-red-600 text-white',
};

export default function BingoCard({ card, sessionId }) {
  const { markedNumbers, calledNumbers, markNumber, autoMark } = useGameStore();
  const { t } = useLanguage();
  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);

  const handleCellClick = (num) => {
    if (num === 0) return; // FREE space
    if (!autoMark) markNumber(num);
  };

  if (!card) return null;

  return (
    <div className="select-none">
      {/* Header row */}
      <div className="grid grid-cols-5 gap-1 mb-1">
        {COLUMNS.map((col) => (
          <div
            key={col}
            className={clsx(
              'flex items-center justify-center rounded-lg font-black text-lg h-10',
              colColors[col]
            )}
          >
            {col}
          </div>
        ))}
      </div>

      {/* Card grid */}
      <div className="grid grid-cols-5 gap-1">
        {Array.from({ length: 5 }, (_, row) =>
          COLUMNS.map((col) => {
            const num = card[col]?.[row];
            const isFree = num === 0;
            const isMarked = isFree || markedNumbers.has(num);
            const isCalled = isFree || calledSet.has(num);

            return (
              <motion.button
                key={`${col}-${row}`}
                onClick={() => handleCellClick(num)}
                whileTap={!isFree ? { scale: 0.9 } : {}}
                className={clsx(
                  'bingo-cell h-10 sm:h-12 md:h-14 text-sm md:text-base',
                  isFree
                    ? 'bingo-cell-free cursor-default'
                    : isMarked
                    ? 'bingo-cell-marked'
                    : isCalled
                    ? 'bingo-cell-default bingo-cell-called'
                    : 'bingo-cell-default'
                )}
                initial={false}
                animate={isMarked && !isFree ? {
                  scale: [1, 1.15, 1],
                  transition: { duration: 0.2 },
                } : {}}
              >
                {isFree ? (
                  <span className="text-xs font-black">FREE</span>
                ) : (
                  <span>{num}</span>
                )}
              </motion.button>
            );
          })
        )}
      </div>

      <p className="text-center text-xs text-gray-500 mt-2">
        {autoMark ? `✓ ${t('game.autoModeActive')}` : t('game.youPlay')}
      </p>
    </div>
  );
}
