const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./db');
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('Seeding database...');

    const adminPassword = await bcrypt.hash('Admin@123456', 12);
    const adminId = uuidv4();

    // Admin user
    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified,
        account_status, role)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, true, true, 'active', 'superadmin')
      ON CONFLICT (phone_number) DO NOTHING
    `, [adminId, 'ADMIN000001', 'System Administrator', '+251900000000', 'admin@ethiobingo.com',
        adminPassword, '1990-01-01']);

    // Admin wallet
    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 0, false) ON CONFLICT (user_id) DO NOTHING
    `, [adminId]);

    // Demo agent
    const agentPassword = await bcrypt.hash('Agent@123456', 12);
    const agentUserId = uuidv4();
    const agentId = uuidv4();

    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified,
        account_status, role)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, true, true, 'active', 'agent')
      ON CONFLICT (phone_number) DO NOTHING
    `, [agentUserId, 'AGENT000001', 'Demo Agent', '+251911000001', 'agent@ethiobingo.com',
        agentPassword, '1985-06-15']);

    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 0, false) ON CONFLICT (user_id) DO NOTHING
    `, [agentUserId]);

    await client.query(`
      INSERT INTO agents (id, user_id, agent_code, display_name, phone_number,
        payment_instructions, payment_method, payment_account, operational_balance, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
      ON CONFLICT (user_id) DO NOTHING
    `, [agentId, agentUserId, 'AGT001', 'Demo Payment Agent', '+251911000001',
        'Send payment via TeleBirr to +251911000001 (Demo Payment Agent). Include your Player ID in the reference.',
        'TeleBirr', '+251911000001', 100000.00]);

    // Demo player 1
    const player1Password = await bcrypt.hash('Player@123456', 12);
    const player1Id = uuidv4();
    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified,
        account_status, role)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, true, true, 'active', 'player')
      ON CONFLICT (phone_number) DO NOTHING
    `, [player1Id, 'EB100001', 'Abebe Girma', '+251922000001', 'abebe@demo.com',
        player1Password, '1995-03-20']);
    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 5000, true) ON CONFLICT (user_id) DO NOTHING
    `, [player1Id]);

    // Demo player 2
    const player2Password = await bcrypt.hash('Player@123456', 12);
    const player2Id = uuidv4();
    await client.query(`
      INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
        date_of_birth, is_age_verified, is_phone_verified, is_kyc_verified,
        account_status, role)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, true, true, 'active', 'player')
      ON CONFLICT (phone_number) DO NOTHING
    `, [player2Id, 'EB100002', 'Tigist Bekele', '+251922000002', 'tigist@demo.com',
        player2Password, '1998-07-14']);
    await client.query(`
      INSERT INTO wallets (user_id, available_balance, is_demo)
      VALUES ($1, 5000, true) ON CONFLICT (user_id) DO NOTHING
    `, [player2Id]);

    // Bingo rooms
    const rooms = [
      { name: 'Bronze Bingo', tier: 'bronze', fee: 20, color: '#CD7F32', desc: 'Entry level room for new players' },
      { name: 'Silver Bingo', tier: 'silver', fee: 50, color: '#C0C0C0', desc: 'Mid-tier room with bigger prizes' },
      { name: 'Gold Bingo', tier: 'gold', fee: 100, color: '#FFD700', desc: 'Premium room for serious players' },
      { name: 'Diamond Bingo', tier: 'diamond', fee: 500, color: '#B9F2FF', desc: 'Elite room with massive prizes' },
    ];

    for (const room of rooms) {
      await client.query(`
        INSERT INTO bingo_rooms (id, name, tier, entry_fee, min_players, max_players,
          number_call_interval_seconds, platform_commission_percent, prize_distribution_percent,
          is_active, is_demo, display_color, description)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, false, $10, $11)
        ON CONFLICT (name) DO NOTHING
      `, [uuidv4(), room.name, room.tier, room.fee, 2, 100, 5, 15.00, 85.00, room.color, room.desc]);
    }

    // Platform settings
    const settings = [
      ['platform_name', 'ETHIO BINGO', 'Platform display name'],
      ['min_deposit_etb', '20', 'Minimum deposit amount in ETB'],
      ['max_deposit_etb', '50000', 'Maximum deposit amount in ETB'],
      ['min_withdrawal_etb', '50', 'Minimum withdrawal amount in ETB'],
      ['max_withdrawal_etb', '10000', 'Maximum withdrawal amount in ETB'],
      ['platform_commission_percent', '15', 'Default platform commission percentage'],
      ['demo_mode', 'true', 'Enable demo/test mode (disable for real-money)'],
      ['min_age_years', '18', 'Minimum age to play'],
      ['withdrawal_auto_approve_limit', '500', 'Auto-approve withdrawals below this ETB amount'],
      ['game_start_countdown_seconds', '30', 'Countdown before game starts after min players join'],
    ];

    for (const [key, value, desc] of settings) {
      await client.query(`
        INSERT INTO platform_settings (key, value, description, updated_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `, [key, value, desc, adminId]);
    }

    await client.query('COMMIT');
    console.log('✅ Database seeded successfully.');
    console.log('');
    console.log('🔑 Admin credentials:');
    console.log('   Phone: +251900000000');
    console.log('   Password: Admin@123456');
    console.log('');
    console.log('🔑 Agent credentials:');
    console.log('   Phone: +251911000001');
    console.log('   Password: Agent@123456');
    console.log('🔑 Player 1 credentials:');
    console.log('   Phone: +251922000001');
    console.log('   Password: Player@123456');
    console.log('   Balance: 5000 ETB (demo)');
    console.log('');
    console.log('🔑 Player 2 credentials:');
    console.log('   Phone: +251922000002');
    console.log('   Password: Player@123456');
    console.log('   Balance: 5000 ETB (demo)');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Seed failed:', error.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
