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

  const res = await client.query(
    `WITH updated AS (
       UPDATE wallets
       SET available_balance = ROUND((available_balance - $2::numeric)::numeric, 2),
           total_wagered = total_wagered + CASE WHEN $3 = 'game_entry' THEN $2::numeric ELSE 0 END,
           updated_at = NOW()
       WHERE user_id = $1 AND available_balance >= $2::numeric
       RETURNING id,
         ROUND((available_balance + $2::numeric)::numeric, 2) AS balance_before,
         available_balance AS balance_after
     ),
     tx AS (
       INSERT INTO wallet_transactions
         (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
          reference_id, reference_type, description, status, is_demo)
       SELECT $4, id, $1, $3, $2::numeric, balance_before, balance_after, $5, $6, $7, 'completed', $8
       FROM updated
       RETURNING id
     )
     SELECT tx.id AS transaction_id, updated.balance_before, updated.balance_after
     FROM updated
     JOIN tx ON TRUE`,
    [userId, amt, type, idempotencyKey, referenceId, referenceType, description, isDemo]
  );

  if (res.rows.length === 0) {
    const walletRes = await client.query(
      'SELECT available_balance FROM wallets WHERE user_id = $1',
      [userId]
    );
    if (walletRes.rows.length === 0) throw new Error('Wallet not found');
    const balanceBefore = parseFloat(walletRes.rows[0].available_balance);
    throw new Error(`Insufficient balance. Available: ${balanceBefore} ETB, Required: ${amt} ETB`);
  }

  const row = res.rows[0];
  return {
    transactionId: row.transaction_id,
    balanceBefore: parseFloat(row.balance_before),
    balanceAfter: parseFloat(row.balance_after),
  };
}

/**
 * Atomic wallet credit — must run inside a DB client transaction.
 */
async function creditWallet(client, { userId, amount, type, referenceId, referenceType, description, isDemo = false }) {
  const amt = parsePositiveAmount(amount);
  const idempotencyKey = uuidv4();

  const res = await client.query(
    `WITH updated AS (
       UPDATE wallets
       SET available_balance = ROUND((available_balance + $2::numeric)::numeric, 2),
           total_deposited = total_deposited + CASE WHEN $3 = 'deposit' THEN $2::numeric ELSE 0 END,
           total_winnings = total_winnings + CASE WHEN $3 = 'prize_win' THEN $2::numeric ELSE 0 END,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING id,
         ROUND((available_balance - $2::numeric)::numeric, 2) AS balance_before,
         available_balance AS balance_after
     ),
     tx AS (
       INSERT INTO wallet_transactions
         (idempotency_key, wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
          reference_id, reference_type, description, status, is_demo)
       SELECT $4, id, $1, $3, $2::numeric, balance_before, balance_after, $5, $6, $7, 'completed', $8
       FROM updated
       RETURNING id
     )
     SELECT tx.id AS transaction_id, updated.balance_before, updated.balance_after
     FROM updated
     JOIN tx ON TRUE`,
    [userId, amt, type, idempotencyKey, referenceId, referenceType, description, isDemo]
  );

  if (res.rows.length === 0) throw new Error('Wallet not found');

  const row = res.rows[0];
  return {
    transactionId: row.transaction_id,
    balanceBefore: parseFloat(row.balance_before),
    balanceAfter: parseFloat(row.balance_after),
  };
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
