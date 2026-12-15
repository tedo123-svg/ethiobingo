const crypto = require('crypto');

const KENO_MIN_STAKE = 2;
const KENO_MAX_STAKE = 5000;
const KENO_MAX_WIN = 100000;
const KENO_MAX_SPOTS = 10;
const KENO_BOARD_MAX = 80;
const KENO_DRAW_COUNT = 20;
const KENO_ROUND_DURATION_SECONDS = 60; // 1 minute
const parsedPickBoost = Number(process.env.KENO_PICK_WEIGHT_BOOST);
const KENO_PICK_WEIGHT_BOOST = Number.isFinite(parsedPickBoost) && parsedPickBoost >= 0
  ? Math.min(parsedPickBoost, 10)
  : 0.05; // +5% relative draw weight on active player-picked numbers

/**
 * Multiplier paytable keyed by number of spots picked (1..10),
 * mapping number of matches (0..spots) to payout multiplier.
 */
const KENO_PAYTABLE = {
  1:  { 1: 3.5 },
  2:  { 1: 1, 2: 10 },
  3:  { 2: 2, 3: 50 },
  4:  { 2: 1.5, 3: 10, 4: 80 },
  5:  { 2: 1, 3: 3, 4: 30, 5: 150 },
  6:  { 3: 2, 4: 15, 5: 60, 6: 500 },
  7:  { 0: 1, 3: 2, 4: 4, 5: 20, 6: 80, 7: 1000 },
  8:  { 0: 1, 4: 5, 5: 15, 6: 50, 7: 200, 8: 2000 },
  9:  { 0: 2, 4: 2, 5: 10, 6: 25, 7: 125, 8: 1000, 9: 5000 },
  10: { 0: 2, 5: 5, 6: 30, 7: 100, 8: 300, 9: 2000, 10: 10000 },
};

/**
 * Cryptographically draw 20 unique winning numbers from 1..80.
 * When boostedNumbers and a positive boostWeight are provided, those numbers
 * receive slightly higher selection weight (1 + boostWeight vs 1).
 */
function drawKenoNumbers(boostedNumbers = [], boostWeight = KENO_PICK_WEIGHT_BOOST) {
  const effectiveBoost = Number.isFinite(boostWeight) && boostWeight > 0
    ? Math.min(boostWeight, 10)
    : 0;
  const boostedSet = new Set(
    Array.isArray(boostedNumbers)
      ? boostedNumbers.filter((n) => Number.isInteger(n) && n >= 1 && n <= KENO_BOARD_MAX)
      : []
  );

  if (effectiveBoost <= 0 || boostedSet.size === 0 || boostedSet.size >= KENO_BOARD_MAX) {
    const pool = Array.from({ length: KENO_BOARD_MAX }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, KENO_DRAW_COUNT);
  }

  const WEIGHT_SCALE = 1000;
  const boostedItemWeight = Math.max(WEIGHT_SCALE + 1, Math.round(WEIGHT_SCALE * (1 + effectiveBoost)));
  const pool = Array.from({ length: KENO_BOARD_MAX }, (_, i) => {
    const num = i + 1;
    return {
      num,
      weight: boostedSet.has(num) ? boostedItemWeight : WEIGHT_SCALE,
    };
  });

  let totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
  const drawn = [];

  for (let k = 0; k < KENO_DRAW_COUNT; k++) {
    let target = crypto.randomInt(0, totalWeight);
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      if (target < pool[i].weight) {
        chosenIdx = i;
        break;
      }
      target -= pool[i].weight;
    }
    const [chosen] = pool.splice(chosenIdx, 1);
    totalWeight -= chosen.weight;
    drawn.push(chosen.num);
  }

  return drawn;
}

/**
 * Validate and normalize a player's Keno number selection (1..10 unique integers in 1..80).
 */
function validateKenoSelection(numbers) {
  if (!Array.isArray(numbers)) {
    throw new Error('Selected numbers must be an array.');
  }
  const unique = [...new Set(numbers.map((n) => Number(n)))];
  if (unique.length !== numbers.length) {
    throw new Error('Duplicate numbers are not allowed.');
  }
  if (unique.length < 1 || unique.length > KENO_MAX_SPOTS) {
    throw new Error(`Select between 1 and ${KENO_MAX_SPOTS} numbers.`);
  }
  for (const n of unique) {
    if (!Number.isInteger(n) || n < 1 || n > KENO_BOARD_MAX) {
      throw new Error(`Numbers must be integers between 1 and ${KENO_BOARD_MAX}.`);
    }
  }
  return unique.sort((a, b) => a - b);
}

/**
 * Evaluate a ticket against the 20 drawn numbers using KENO_PAYTABLE.
 */
function evaluateKenoTicket(selectedNumbers, drawnNumbers, stake) {
  const drawnSet = new Set(drawnNumbers);
  const matchedNumbers = selectedNumbers.filter((n) => drawnSet.has(n));
  const matchesCount = matchedNumbers.length;
  const spots = selectedNumbers.length;
  const multiplier = KENO_PAYTABLE[spots]?.[matchesCount] || 0;
  const rawPayout = +(Number(stake) * multiplier).toFixed(2);
  const payout = Math.min(KENO_MAX_WIN, rawPayout);
  return { matchedNumbers, matchesCount, multiplier, payout };
}

module.exports = {
  KENO_MIN_STAKE,
  KENO_MAX_STAKE,
  KENO_MAX_WIN,
  KENO_MAX_SPOTS,
  KENO_BOARD_MAX,
  KENO_DRAW_COUNT,
  KENO_ROUND_DURATION_SECONDS,
  KENO_PICK_WEIGHT_BOOST,
  KENO_PAYTABLE,
  drawKenoNumbers,
  validateKenoSelection,
  evaluateKenoTicket,
};
