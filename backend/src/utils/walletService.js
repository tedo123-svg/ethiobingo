const { v4: uuidv4 } = require('uuid');

/**
 * Parse and validate positive monetary amount rounded to 2 decimal places.
 */
function parsePositiveAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Amount must be a positive number');
  }
  return +num.toFixed(2);
}

/**
 * Atomic wallet debit — must run inside a DB client transaction.
 * Throws if insufficient funds.
 */
async function debitWallet(client, { userId, amount, type, referenceId, referenceType, description, isDemo = false }) {
  const amt = parsePositiveAmount(amount);
  const idempotencyKey = uuidv4();

  // Lock and fetch wallet row
  const walletRes = await client.query(
    'SELECT id, available_balance FROM wallets WHERE user_id = $1 FOR UPDATE',
    [userId]
  );
  if (walletRes.rows.length === 0) throw new Error('Wallet not found');

  const wallet = walletRes.rows[0];
  const balanceBefore = parseFloat(wallet.available_balance);

  if (balanceBefore < amt) {
    throw new Error(`Insufficient balance. Available: ${balanceBefore} ETB, Required: ${amt} ETB`);
  }

  const balanceAfter = +(balanceBefore - amt).toFixed(2);

  await client.query(
    'UPDATE wallets SET available_balance = $1, total_wagered = total_wagered + $2, updated_at = NOW() WHERE id = $3',
    [balanceAfter, type === 'game_entry' ? amt : 0, wallet.id]
  );

  const txRes = await client.query(
    `INSERT INTO wallet_transactions
      (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
       reference_id, reference_type, description, status, is_demo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'completed',$11)
     RETURNING id`,
    [idempotencyKey, wallet.id, userId, type, amt, balanceBefore, balanceAfter,
     referenceId, referenceType, description, isDemo]
  );

  return { transactionId: txRes.rows[0].id, balanceBefore, balanceAfter };
}

/**
 * Atomic wallet credit — must run inside a DB client transaction.
 */
async function creditWallet(client, { userId, amount, type, referenceId, referenceType, description, isDemo = false }) {
  const amt = parsePositiveAmount(amount);
  const idempotencyKey = uuidv4();

  const walletRes = await client.query(
    'SELECT id, available_balance, total_deposited, total_winnings FROM wallets WHERE user_id = $1 FOR UPDATE',
    [userId]
  );
  if (walletRes.rows.length === 0) throw new Error('Wallet not found');

  const wallet = walletRes.rows[0];
  const balanceBefore = parseFloat(wallet.available_balance);
  const balanceAfter = +(balanceBefore + amt).toFixed(2);

  const depositDelta = type === 'deposit' ? amt : 0;
  const winningsDelta = type === 'prize_win' ? amt : 0;

  await client.query(
    `UPDATE wallets
     SET available_balance = $1,
         total_deposited = total_deposited + $2,
         total_winnings = total_winnings + $3,
         updated_at = NOW()
     WHERE id = $4`,
    [balanceAfter, depositDelta, winningsDelta, wallet.id]
  );

  const txRes = await client.query(
    `INSERT INTO wallet_transactions
      (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
       reference_id, reference_type, description, status, is_demo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'completed',$11)
     RETURNING id`,
    [idempotencyKey, wallet.id, userId, type, amt, balanceBefore, balanceAfter,
     referenceId, referenceType, description, isDemo]
  );

  return { transactionId: txRes.rows[0].id, balanceBefore, balanceAfter };
}

module.exports = { debitWallet, creditWallet };
