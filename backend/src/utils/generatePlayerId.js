const { query } = require('../database/db');

/**
 * Generate a unique player ID in the format EB-XXXXXX
 */
async function generatePlayerId() {
  let playerId;
  let isUnique = false;
  let attempts = 0;

  while (!isUnique && attempts < 10) {
    const num = Math.floor(100000 + Math.random() * 900000);
    playerId = `EB${num}`;
    const result = await query('SELECT id FROM users WHERE player_id = $1', [playerId]);
    if (result.rows.length === 0) isUnique = true;
    attempts++;
  }

  if (!isUnique) throw new Error('Failed to generate unique player ID');
  return playerId;
}

module.exports = generatePlayerId;
