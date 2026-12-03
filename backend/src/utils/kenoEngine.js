const crypto = require('crypto');

const KENO_MIN_STAKE = 10;
const KENO_MAX_STAKE = 5000;
const KENO_MAX_SPOTS = 10;
const KENO_BOARD_MAX = 80;
const KENO_DRAW_COUNT = 20;
const KENO_ROUND_DURATION_SECONDS = 60; // 1 minute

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
 * Cryptographically shuffle 1..80 and draw 20 unique winning numbers.
 */
function drawKenoNumbers() {
  const pool = Array.from({ length: KENO_BOARD_MAX }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, KENO_DRAW_COUNT);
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
  const payout = +(Number(stake) * multiplier).toFixed(2);
  return { matchedNumbers, matchesCount, multiplier, payout };
}

module.exports = {
  KENO_MIN_STAKE,
  KENO_MAX_STAKE,
  KENO_MAX_SPOTS,
  KENO_BOARD_MAX,
  KENO_DRAW_COUNT,
  KENO_ROUND_DURATION_SECONDS,
  KENO_PAYTABLE,
  drawKenoNumbers,
  validateKenoSelection,
  evaluateKenoTicket,
};
