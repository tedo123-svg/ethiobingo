const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { query, withTransaction } = require('../database/db');
const { authenticate } = require('../middleware/auth');
const generatePlayerId = require('../utils/generatePlayerId');

const router = express.Router();

function normalizePhone(phone) {
  return typeof phone === 'string' ? phone.replace(/[\s-]+/g, '').trim() : '';
}

function isAtLeast18(dobString) {
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return { valid: false, isAdult: false };
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return { valid: true, isAdult: age >= 18 };
}

/**
 * Generate and store an OTP (in production, send via SMS provider).
 */
async function createOTP(phoneNumber, purpose) {
  // Invalidate old OTPs
  await query(
    "UPDATE otp_tokens SET is_used = true WHERE phone_number = $1 AND purpose = $2 AND is_used = false",
    [phoneNumber, purpose]
  );

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  await query(
    'INSERT INTO otp_tokens (phone_number, otp_code, purpose, expires_at) VALUES ($1, $2, $3, $4)',
    [phoneNumber, otp, purpose, expiresAt]
  );

  // In production: send SMS via provider. In development, return in response.
  console.log(`[OTP] ${phoneNumber} → ${otp} (${purpose})`);
  return otp;
}

async function verifyOTP(phoneNumber, code, purpose) {
  const result = await query(
    `SELECT * FROM otp_tokens
     WHERE phone_number = $1 AND purpose = $2
     AND is_used = false AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [phoneNumber, purpose]
  );

  if (result.rows.length === 0) return false;

  const tokenRow = result.rows[0];
  if (tokenRow.otp_code !== String(code).trim()) {
    const attempts = (tokenRow.attempts || 0) + 1;
    await query(
      'UPDATE otp_tokens SET attempts = $1, is_used = $2 WHERE id = $3',
      [attempts, attempts >= 5, tokenRow.id]
    );
    return false;
  }

  await query('UPDATE otp_tokens SET is_used = true WHERE id = $1', [tokenRow.id]);
  return true;
}

// POST /api/auth/send-otp
router.post('/send-otp', async (req, res, next) => {
  try {
    const phone_number = normalizePhone(req.body.phone_number);
    const { purpose } = req.body;
    if (!phone_number || !purpose) {
      return res.status(400).json({ success: false, message: 'Phone number and purpose required' });
    }

    const validPurposes = ['registration', 'login', 'withdrawal'];
    if (!validPurposes.includes(purpose)) {
      return res.status(400).json({ success: false, message: 'Invalid purpose' });
    }

    // Rate limit: max 3 OTPs per 10 minutes
    const recent = await query(
      "SELECT COUNT(*) FROM otp_tokens WHERE phone_number = $1 AND created_at > NOW() - INTERVAL '10 minutes'",
      [phone_number]
    );
    if (parseInt(recent.rows[0].count) >= 3) {
      return res.status(429).json({ success: false, message: 'Too many OTP requests. Please wait 10 minutes.' });
    }

    const otp = await createOTP(phone_number, purpose);

    const responseData = { success: true, message: 'OTP sent successfully' };
    // In development, include OTP for testing
    if (process.env.NODE_ENV !== 'production') {
      responseData.otp = otp;
      responseData.note = 'OTP included in response (development mode only)';
    }

    res.json(responseData);
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const { full_name, email, password } = req.body;
    const phone_number = normalizePhone(req.body.phone_number);

    if (!full_name || !phone_number || !email || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    // Basic email format check
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Invalid email address' });
    }

    // Password strength
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
    }

    // Check if phone already registered
    const existingPhone = await query('SELECT id FROM users WHERE phone_number = $1', [phone_number]);
    if (existingPhone.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'Phone number already registered' });
    }

    // Check if email already registered
    const existingEmail = await query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existingEmail.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'Email address already registered' });
    }

    const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS) || 12);
    const playerId = await generatePlayerId();
    const userId = uuidv4();
    const isDemo = process.env.DEMO_MODE === 'true';

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (id, player_id, full_name, phone_number, email, password_hash,
          date_of_birth, is_age_verified, is_phone_verified, account_status, role)
         VALUES ($1, $2, $3, $4, $5, $6, '2000-01-01', true, true, 'active', 'player')`,
        [userId, playerId, full_name.trim(), phone_number, email.toLowerCase(), passwordHash]
      );

      // Create wallet
      await client.query(
        'INSERT INTO wallets (user_id, available_balance, is_demo) VALUES ($1, 0, $2)',
        [userId, isDemo]
      );

      // Audit log
      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata) VALUES ($1, 'user_registered', 'user', $2, $3)",
        [userId, userId, JSON.stringify({ player_id: playerId, phone: phone_number, email })]
      );
    });

    const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: {
        token,
        player_id: playerId,
        full_name: full_name.trim(),
        user: {
          id: userId,
          player_id: playerId,
          full_name: full_name.trim(),
          phone_number,
          email: email.toLowerCase(),
          role: 'player',
          is_kyc_verified: false,
          avatar_url: null,
        },
        balance: 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    const result = await query('SELECT id, full_name FROM users WHERE email = $1', [email.toLowerCase()]);

    // Always respond success to prevent email enumeration
    if (result.rows.length === 0) {
      return res.json({ success: true, message: 'If that email is registered, a reset link has been sent.' });
    }

    const user = result.rows[0];
    const resetToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    // Store hashed token
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    await query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET token_hash = $2, expires_at = $3, is_used = false`,
      [user.id, tokenHash, expiresAt]
    );

    // In production: send email with reset link
    // The reset link would be: FRONTEND_URL/reset-password?token=resetToken
    console.log(`[PASSWORD RESET] Token for ${email}: ${resetToken}`);

    const responseData = { success: true, message: 'If that email is registered, a reset link has been sent.' };
    if (process.env.NODE_ENV !== 'production') {
      responseData.dev_token = resetToken;
      responseData.note = 'Token included in response (development mode only)';
    }

    res.json(responseData);
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ success: false, message: 'Token and new password are required' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const result = await query(
      `SELECT * FROM password_reset_tokens
       WHERE token_hash = $1 AND is_used = false AND expires_at > NOW()`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
    }

    const { user_id } = result.rows[0];
    const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS) || 12);

    await withTransaction(async (client) => {
      await client.query(
        'UPDATE users SET password_hash = $1, login_attempts = 0, locked_until = NULL WHERE id = $2',
        [passwordHash, user_id]
      );
      await client.query(
        'UPDATE password_reset_tokens SET is_used = true WHERE user_id = $1',
        [user_id]
      );
      await client.query(
        "INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'password_reset', 'user', $1)",
        [user_id]
      );
    });

    res.json({ success: true, message: 'Password reset successfully. You can now log in.' });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const phone_number = normalizePhone(req.body.phone_number);
    const { password } = req.body;

    if (!phone_number || !password) {
      return res.status(400).json({ success: false, message: 'Phone and password required' });
    }

    const result = await query(
      'SELECT * FROM users WHERE phone_number = $1',
      [phone_number]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid phone or password' });
    }

    const user = result.rows[0];

    // Check if account is locked
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({ success: false, message: 'Account temporarily locked. Please try again later.' });
    }

    if (!['active', 'pending_verification'].includes(user.account_status)) {
      return res.status(403).json({ success: false, message: `Account ${user.account_status}` });
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      // Increment failed attempts
      const attempts = (user.login_attempts || 0) + 1;
      const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await query(
        'UPDATE users SET login_attempts = $1, locked_until = $2 WHERE id = $3',
        [attempts, lockUntil, user.id]
      );
      return res.status(401).json({ success: false, message: 'Invalid phone or password' });
    }

    // Reset login attempts on success
    await query(
      'UPDATE users SET login_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1',
      [user.id]
    );

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

    // Get wallet balance
    const walletResult = await query('SELECT available_balance FROM wallets WHERE user_id = $1', [user.id]);
    const balance = walletResult.rows[0]?.available_balance || 0;

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: {
          id: user.id,
          player_id: user.player_id,
          full_name: user.full_name,
          phone_number: user.phone_number,
          email: user.email,
          role: user.role,
          is_kyc_verified: user.is_kyc_verified,
          avatar_url: user.avatar_url,
        },
        balance,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT u.id, u.player_id, u.full_name, u.phone_number, u.email, u.role,
        u.is_phone_verified, u.is_kyc_verified, u.account_status, u.avatar_url,
        u.self_excluded, u.spending_limit_daily, u.created_at,
        w.available_balance, w.pending_deposit, w.total_deposited, w.total_winnings, w.total_wagered
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/logout
router.post('/logout', authenticate, (req, res) => {
  // JWT is stateless; client should delete the token.
  // In production, maintain a token blacklist or use refresh tokens.
  res.json({ success: true, message: 'Logged out successfully' });
});

module.exports = router;
