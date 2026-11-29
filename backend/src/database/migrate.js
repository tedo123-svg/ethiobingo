const fs = require('fs');
const path = require('path');
const { pool } = require('./db');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('Running database migrations...');
    const schemaSQL = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSQL);
    console.log('✅ Database schema applied successfully.');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
