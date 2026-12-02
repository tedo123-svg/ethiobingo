'use client';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import useGameStore from '../../store/gameStore';
import { useLanguage } from '../../lib/LanguageContext';

const colColors = {
  B: 'from-blue-600 to-blue-800',
  I: 'from-purple-600 to-purple-800',
  N: 'from-green-600 to-green-800',
  G: 'from-amber-500 to-amber-700',
  O: 'from-red-600 to-red-800',
};

function getColumn(number) {
  if (number >= 1  && number <= 15) return 'B';
  if (number >= 16 && number <= 30) return 'I';
  if (number >= 31 && number <= 45) return 'N';
  if (number >= 46 && number <= 60) return 'G';
  if (number >= 61 && number <= 75) return 'O';
  return 'N';
}

function BingoBall({ number, size = 'lg', dimmed = false }) {
  const col = getColumn(number);
  return (
    <div className={clsx(
      'rounded-full flex flex-col items-center justify-center font-black shadow-bingo-ball',
      `bg-gradient-to-br ${colColors[col]}`,
      size === 'lg'  ? 'w-16 h-16 text-xl' :
      size === 'md'  ? 'w-12 h-12 text-base' :
                       'w-8  h-8  text-xs',
      dimmed ? 'opacity-30' : ''
    )}>
      <span className="text-white/60 text-[8px] leading-none">{col}</span>
      <span className="text-white leading-none">{number}</span>
    </div>
  );
}

// Compact horizontal strip — used on mobile inside the game page
export function NumberDisplayCompact() {
  const { currentNumber, calledNumbers, gameStatus } = useGameStore();
  const { t } = useLanguage();
  const recent = [...calledNumbers].reverse().slice(0, 6);

  return (
    <div className="card py-3 px-4">
      <div className="flex items-center gap-3">
        {/* Current ball */}
        <div className="flex-shrink-0">
          <AnimatePresence mode="wait">
            {currentNumber ? (
              <motion.div key={currentNumber}
                initial={{ rotateY: 90, scale: 0.5, opacity: 0 }}
                animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                transition={{ duration: 0.2, type: 'spring', stiffness: 300, damping: 20 }}>
                <div className={clsx(
                  'w-14 h-14 rounded-full flex flex-col items-center justify-center font-black shadow-gold-lg border-4 border-gold-400',
                  `bg-gradient-to-br ${colColors[getColumn(currentNumber)]}`
                )}>
                  <span className="text-white/70 text-[9px] leading-none">{getColumn(currentNumber)}</span>
                  <span className="text-white text-xl leading-none">{currentNumber}</span>
                </div>
              </motion.div>
            ) : (
              <motion.div key="waiting"
                className="w-14 h-14 rounded-full bg-navy-900 border-2 border-navy-600 flex items-center justify-center">
                <span className="text-gray-600 text-[9px] text-center">
                  {gameStatus === 'waiting' ? '…' : '—'}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Recent balls + count */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap mb-1">
            {recent.map((n, i) => (
              <BingoBall key={`${n}-${i}`} number={n} size="sm" dimmed={i > 2} />
            ))}
          </div>
          <div className="w-full bg-navy-900 rounded-full h-1">
            <div className="bg-gold-gradient h-1 rounded-full transition-all duration-500"
              style={{ width: `${(calledNumbers.length / 75) * 100}%` }} />
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{calledNumbers.length}/75 {t('game.numbersCalled')}</p>
        </div>
      </div>
    </div>
  );
}

// Full vertical display — used on desktop left column
export default function NumberDisplay() {
  const { currentNumber, calledNumbers, gameStatus } = useGameStore();
  const { t } = useLanguage();
  const recent = [...calledNumbers].reverse().slice(0, 8);

  return (
    <div className="card text-center">
      <h3 className="text-sm text-gray-400 font-medium mb-3 uppercase tracking-wider">{t('game.currentNumber')}</h3>

      <div className="flex justify-center mb-4 min-h-20">
        <AnimatePresence mode="wait">
          {currentNumber ? (
            <motion.div key={currentNumber}
              initial={{ rotateY: 90, scale: 0.5, opacity: 0 }}
              animate={{ rotateY: 0, scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ duration: 0.2, type: 'spring', stiffness: 300, damping: 20 }}>
              <div className={clsx(
                'w-20 h-20 rounded-full flex flex-col items-center justify-center font-black shadow-gold-lg',
                `bg-gradient-to-br ${colColors[getColumn(currentNumber)]}`,
                'border-4 border-gold-400'
              )}>
                <span className="text-white/70 text-xs leading-none">{getColumn(currentNumber)}</span>
                <span className="text-white text-3xl leading-none">{currentNumber}</span>
              </div>
            </motion.div>
          ) : (
            <motion.div key="waiting"
              className="w-20 h-20 rounded-full bg-navy-900 border-2 border-navy-600 flex items-center justify-center">
              <span className="text-gray-600 text-xs text-center px-2">
                {gameStatus === 'waiting' ? t('game.waitingPlayers') : gameStatus === 'starting' ? t('game.starting') : '—'}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="text-xs text-gray-500 mb-3">{calledNumbers.length} / 75 {t('game.numbersCalled')}</p>

      <div className="w-full bg-navy-900 rounded-full h-1.5 mb-4">
        <div className="bg-gold-gradient h-1.5 rounded-full transition-all duration-500"
          style={{ width: `${(calledNumbers.length / 75) * 100}%` }} />
      </div>

      {recent.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-2">{t('game.recentNumbers')}</p>
          <div className="flex flex-wrap gap-1.5 justify-center">
            {recent.map((n, i) => (
              <BingoBall key={`${n}-${i}`} number={n} size="sm" dimmed={i > 3} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

