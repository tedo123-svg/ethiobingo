const crypto = require('crypto');

const CARD_CACHE = new Map();

/**
 * Deterministic Fisher-Yates sample of `count` numbers from [min, max] seeded by (cardNumber, col).
 */
function getDeterministicSample(min, max, count, seedKey) {
  const pool = [];
  for (let i = min; i <= max; i++) pool.push(i);

  // Derive deterministic uint32 values from SHA-256 chain
  let digest = crypto.createHash('sha256').update(seedKey).digest();
  let offset = 0;

  for (let i = pool.length - 1; i > 0; i--) {
    if (offset + 4 > digest.length) {
      digest = crypto.createHash('sha256').update(digest).digest();
      offset = 0;
    }
    const rand = digest.readUInt32BE(offset);
    offset += 4;
    const j = rand % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count);
}

const BINGO_RANGES = {
  B: [1, 15],
  I: [16, 30],
  N: [31, 45],
  G: [46, 60],
  O: [61, 75],
};

function cloneCard(card) {
  return {
    B: [...card.B],
    I: [...card.I],
    N: [...card.N],
    G: [...card.G],
    O: [...card.O],
  };
}

/**
 * BINGO CARD GENERATION
 * B: 1-15, I: 16-30, N: 31-45, G: 46-60, O: 61-75
 * N[2] (index 2 of N column) is the FREE space.
 * When `cardNumber` is provided, the numbers and their positions are constant for that cardNumber.
 */
function generateBingoCard(cardNumber) {
  const parsed = cardNumber !== undefined && cardNumber !== null ? parseInt(cardNumber, 10) : null;
  if (Number.isInteger(parsed) && parsed > 0) {
    if (CARD_CACHE.has(parsed)) {
      return cloneCard(CARD_CACHE.get(parsed));
    }

    const card = {};
    for (const [col, [min, max]] of Object.entries(BINGO_RANGES)) {
      card[col] = getDeterministicSample(min, max, 5, `ethio-bingo-card-${parsed}-${col}`);
    }
    card.N[2] = 0;

    CARD_CACHE.set(parsed, card);
    return cloneCard(card);
  }

  const card = {};
  for (const [col, [min, max]] of Object.entries(BINGO_RANGES)) {
    card[col] = getSecureRandomSample(min, max, 5);
  }

  // N[2] = FREE space
  card.N[2] = 0;
  return card;
}

/**
 * Cryptographically secure random sample of `count` numbers from [min, max] inclusive.
 */
function getSecureRandomSample(min, max, count) {
  const pool = [];
  for (let i = min; i <= max; i++) pool.push(i);

  // Fisher-Yates using secure random bytes
  for (let i = pool.length - 1; i > 0; i--) {
    const bytes = crypto.randomBytes(4);
    const rand = bytes.readUInt32BE(0);
    const j = rand % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count);
}

/**
 * Generate a randomized calling order for 75 Bingo numbers.
 * Uses cryptographically secure shuffle.
 */
function generateCallingOrder() {
  const numbers = Array.from({ length: 75 }, (_, i) => i + 1);
  for (let i = numbers.length - 1; i > 0; i--) {
    const bytes = crypto.randomBytes(4);
    const rand = bytes.readUInt32BE(0);
    const j = rand % (i + 1);
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  return numbers;
}

/**
 * Convert a flat card JSONB object into a 5x5 grid for pattern detection.
 * Grid[row][col]: row 0-4, col 0-4 (B,I,N,G,O)
 */
function cardToGrid(card) {
  const cols = ['B', 'I', 'N', 'G', 'O'];
  const grid = [];
  for (let row = 0; row < 5; row++) {
    grid[row] = cols.map((col) => card[col][row]);
  }
  return grid;
}

/**
 * SERVER-SIDE winner validation.
 * Returns { isWinner: bool, pattern: string|null }
 */
function validateWin(card, calledNumbers, patterns = ['horizontal', 'vertical', 'diagonal', 'full_house', 'four_corners']) {
  const calledSet = new Set(calledNumbers);
  const cols = ['B', 'I', 'N', 'G', 'O'];

  // FREE space counts as called
  const isCalled = (num) => num === 0 || calledSet.has(num);

  for (const pattern of patterns) {
    if (pattern === 'horizontal') {
      for (let row = 0; row < 5; row++) {
        const rowNums = cols.map((col) => card[col][row]);
        if (rowNums.every(isCalled)) return { isWinner: true, pattern: 'horizontal' };
      }
    }

    if (pattern === 'vertical') {
      for (const col of cols) {
        if (card[col].every(isCalled)) return { isWinner: true, pattern: 'vertical' };
      }
    }

    if (pattern === 'diagonal') {
      // Top-left to bottom-right
      const diag1 = cols.map((col, i) => card[col][i]);
      if (diag1.every(isCalled)) return { isWinner: true, pattern: 'diagonal' };

      // Top-right to bottom-left
      const diag2 = cols.map((col, i) => card[col][4 - i]);
      if (diag2.every(isCalled)) return { isWinner: true, pattern: 'diagonal' };
    }

    if (pattern === 'full_house') {
      const all = cols.flatMap((col) => card[col]);
      if (all.every(isCalled)) return { isWinner: true, pattern: 'full_house' };
    }

    if (pattern === 'four_corners') {
      const corners = [card.B[0], card.O[0], card.B[4], card.O[4]];
      if (corners.every(isCalled)) return { isWinner: true, pattern: 'four_corners' };
    }
  }

  return { isWinner: false, pattern: null };
}

/**
 * Calculate all numbers marked on a card given called numbers.
 */
function getMarkedNumbers(card, calledNumbers) {
  const calledSet = new Set(calledNumbers);
  const cols = ['B', 'I', 'N', 'G', 'O'];
  const marked = [];

  for (const col of cols) {
    for (const num of card[col]) {
      if (num === 0 || calledSet.has(num)) marked.push(num);
    }
  }

  return marked;
}

/**
 * Get column letter for a Bingo number.
 */
function getColumn(number) {
  if (number >= 1 && number <= 15) return 'B';
  if (number >= 16 && number <= 30) return 'I';
  if (number >= 31 && number <= 45) return 'N';
  if (number >= 46 && number <= 60) return 'G';
  if (number >= 61 && number <= 75) return 'O';
  return null;
}

module.exports = {
  generateBingoCard,
  generateCallingOrder,
  validateWin,
  getMarkedNumbers,
  getColumn,
  getSecureRandomSample,
};
