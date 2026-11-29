const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./db');
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

async function addPlayers() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const password = await bcrypt.hash('Player@123456', 12);

    // Player 1
    const p1Id = uuidv4();
    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified, account_status, role)
      VALUES ($1,'EB100001','Abebe Girma','+251922000001','abebe@demo.com',$2,'1995-03-20',true,true,true,'active','player')
      ON CONFLICT (phone_number) DO NOTHING
    `, [p1Id, password]);

    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 5000, true)
      ON CONFLICT (user_id) DO NOTHING
    `, [p1Id]);

    // Player 2
    const p2Id = uuidv4();
    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified, account_status, role)
      VALUES ($1,'EB100002','Tigist Bekele','+251922000002','tigist@demo.com',$2,'1998-07-14',true,true,true,'active','player')
      ON CONFLICT (phone_number) DO NOTHING
    `, [p2Id, password]);

    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 5000, true)
      ON CONFLICT (user_id) DO NOTHING
    `, [p2Id]);

    await client.query('COMMIT');
    console.log('✅ Players added successfully!');
    console.log('');
    console.log('Player 1 → +251922000001 / Player@123456 / Balance: 5000 ETB');
    console.log('Player 2 → +251922000002 / Player@123456 / Balance: 5000 ETB');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Failed:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}
addPlayers();
