const path = require('path');
const { pool } = require('./db');
const { resetAllUserBalances } = require('../utils/walletService');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { resetCount } = await resetAllUserBalances(client);
    await client.query('COMMIT');
    console.log(`✅ Reset ${resetCount} user wallet balance(s) to 0.00 ETB.`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Failed to reset user balances:', error.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
