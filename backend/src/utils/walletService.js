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
  const wagerDelta = type === 'game_entry' ? amt : 0;

  const updatedRes = await client.query(
    `UPDATE wallets
     SET available_balance = ROUND((available_balance - $2::numeric)::numeric, 2),
         total_wagered = total_wagered + $3::numeric,
         updated_at = NOW()
     WHERE user_id = $1 AND available_balance >= $2::numeric
     RETURNING id,
       ROUND((available_balance + $2::numeric)::numeric, 2) AS balance_before,
       available_balance AS balance_after`,
    [userId, amt, wagerDelta]
  );

  if (updatedRes.rows.length === 0) {
    const walletRes = await client.query(
      'SELECT available_balance FROM wallets WHERE user_id = $1',
      [userId]
    );
    if (walletRes.rows.length === 0) throw new Error('Wallet not found');
    const balanceBefore = parseFloat(walletRes.rows[0].available_balance);
    throw new Error(`Insufficient balance. Available: ${balanceBefore} ETB, Required: ${amt} ETB`);
  }

  const wallet = updatedRes.rows[0];
  const balanceBefore = parseFloat(wallet.balance_before);
  const balanceAfter = parseFloat(wallet.balance_after);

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
  const depositDelta = type === 'deposit' ? amt : 0;
  const winningsDelta = type === 'prize_win' ? amt : 0;

  const updatedRes = await client.query(
    `UPDATE wallets
     SET available_balance = ROUND((available_balance + $2::numeric)::numeric, 2),
         total_deposited = total_deposited + $3::numeric,
         total_winnings = total_winnings + $4::numeric,
         updated_at = NOW()
     WHERE user_id = $1
     RETURNING id,
       ROUND((available_balance - $2::numeric)::numeric, 2) AS balance_before,
       available_balance AS balance_after`,
    [userId, amt, depositDelta, winningsDelta]
  );

  if (updatedRes.rows.length === 0) throw new Error('Wallet not found');

  const wallet = updatedRes.rows[0];
  const balanceBefore = parseFloat(wallet.balance_before);
  const balanceAfter = parseFloat(wallet.balance_after);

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
 * Reset all user wallet balances (available, locked, pending) to 0 inside a transaction.
 */
async function resetAllUserBalances(client, { actorId = null, reason = 'Demo balance reset to 0 for system launch' } = {}) {
  const walletsRes = await client.query(
    `SELECT id, user_id, available_balance, locked_balance, pending_deposit, is_demo
     FROM wallets
     WHERE available_balance <> 0 OR locked_balance <> 0 OR pending_deposit <> 0
     FOR UPDATE`
  );

  for (const w of walletsRes.rows) {
    const prevAvailable = parseFloat(w.available_balance || 0);
    if (prevAvailable > 0) {
      await client.query(
        `INSERT INTO wallet_transactions
          (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
           description, status, is_demo, metadata)
         VALUES ($1,$2,$3,'adjustment',$4,$5,0,$6,'completed',$7,$8)`,
        [
          uuidv4(), w.id, w.user_id, prevAvailable, prevAvailable,
          reason, !!w.is_demo,
          JSON.stringify({ reset_by: actorId, reason }),
        ]
      );
    }
  }

  await client.query(
    `UPDATE wallets
     SET available_balance = 0,
         locked_balance = 0,
         pending_deposit = 0,
         is_demo = false,
         updated_at = NOW()
     WHERE available_balance <> 0 OR locked_balance <> 0 OR pending_deposit <> 0 OR is_demo = true`
  );

  if (actorId) {
    await client.query(
      "INSERT INTO audit_logs (user_id, action, entity_type, metadata) VALUES ($1, 'all_balances_reset', 'wallet', $2)",
      [actorId, JSON.stringify({ reset_count: walletsRes.rows.length, reason })]
    );
  }

  return { resetCount: walletsRes.rows.length };
}

module.exports = { debitWallet, creditWallet, resetAllUserBalances };
