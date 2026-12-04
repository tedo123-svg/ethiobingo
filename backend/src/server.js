const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const authRoutes = require('./routes/auth');
const walletRoutes = require('./routes/wallet');
const depositRoutes = require('./routes/deposits');
const withdrawalRoutes = require('./routes/withdrawals');
const roomRoutes = require('./routes/rooms');
const adminRoutes = require('./routes/admin');
const profileRoutes = require('./routes/profile');
const kenoRoutes = require('./routes/keno');
const errorHandler = require('./middleware/errorHandler');
const initializeSocket = require('./game/socketHandler');
const { query } = require('./database/db');

const app = express();
const server = http.createServer(app);

// Trust Fly.io / reverse proxy headers
app.set('trust proxy', 1);

const isDev = process.env.NODE_ENV !== 'production';
const configuredOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true; // curl / mobile native / same-origin
  if (configuredOrigins.includes(origin)) return true;
  if (isDev) {
    // Allow localhost and private LAN IPs (phone/tablet on same Wi-Fi) in development
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin)) {
      return true;
    }
  }
  return false;
}

const corsOriginCheck = (origin, callback) => {
  if (isAllowedOrigin(origin)) return callback(null, true);
  callback(new Error(`Origin ${origin} not allowed by CORS`));
};

// =============================================
// SOCKET.IO
// =============================================
const io = new Server(server, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
});

const { gameManager, kenoManager } = initializeSocket(io);
app.set('gameManager', gameManager);
app.set('kenoManager', kenoManager);

// =============================================
// MIDDLEWARE
// =============================================
app.use(cors({
  origin: corsOriginCheck,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(helmet({
  contentSecurityPolicy: false, // Frontend handles CSP
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use('/uploads', (req, res, next) => {
  res.removeHeader('X-Frame-Options');
  next();
}, express.static(path.join(__dirname, '../uploads'), { dotfiles: 'deny' }));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// Rate limiting — disabled in development for ease of use
// In production, re-enable with appropriate limits
if (!isDev) {
  const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 500,
    message: { success: false, message: 'Too many requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', limiter);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    message: { success: false, message: 'Too many auth attempts.' },
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/send-otp', authLimiter);
}

// Serve uploaded receipts
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// =============================================
// ROUTES
// =============================================
app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/deposits', depositRoutes);
app.use('/api/withdrawals', withdrawalRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/keno', kenoRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    platform: 'HahuBingo',
    version: '1.0.0',
    demo_mode: process.env.DEMO_MODE === 'true',
    timestamp: new Date().toISOString(),
  });
});

// Demo mode disclaimer endpoint
app.get('/api/disclaimer', (req, res) => {
  res.json({
    demo_mode: process.env.DEMO_MODE === 'true',
    message: process.env.DEMO_MODE === 'true'
      ? '⚠️ DEMO MODE: This platform is operating in demo mode. No real money transactions are processed. Real-money mode requires valid gambling licenses and payment-provider authorization.'
      : '🎮 HahuBingo - Real-money gaming platform. Gamble responsibly. 18+ only.',
    min_age: 18,
    responsible_gaming: 'https://ethiobingo.com/responsible-gaming',
  });
});

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint not found' });
});

// Error handler
app.use(errorHandler);

// Ensure incremental schema columns exist on startup
async function ensureSchema() {
  try {
    await Promise.all([
      query('ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES agents(id)'),
      query('CREATE INDEX IF NOT EXISTS idx_withdrawals_agent ON withdrawals(agent_id)'),
      query('CREATE INDEX IF NOT EXISTS idx_withdrawals_agent_status ON withdrawals(agent_id, status)'),
      query('CREATE INDEX IF NOT EXISTS idx_deposits_agent_status ON deposits(agent_id, status)'),
      query('CREATE INDEX IF NOT EXISTS idx_sessions_room_status ON game_sessions(room_id, status, created_at DESC)'),
      query('CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC)'),
      query('CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created ON wallet_transactions(user_id, created_at DESC)'),
      query(`ALTER TABLE bingo_rooms ALTER COLUMN winning_patterns SET DEFAULT '["horizontal","vertical","diagonal","full_house","four_corners"]'::jsonb`),
      query(`UPDATE bingo_rooms SET winning_patterns = winning_patterns || '["four_corners"]'::jsonb WHERE NOT (winning_patterns @> '["four_corners"]'::jsonb)`),
    ]);
  } catch (err) {
    console.warn('Startup schema check skipped:', err.message);
  }
}

// =============================================
// START SERVER
// =============================================
const PORT = process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  ensureSchema();
  console.log('');
  console.log('  ╔══════════════════════════════════════════╗');
  console.log('  ║         HahuBingo BACKEND              ║');
  console.log('  ╠══════════════════════════════════════════╣');
  console.log(`  ║  Server: http://localhost:${PORT}           ║`);
  console.log(`  ║  Mode:   ${(process.env.NODE_ENV || 'development').padEnd(32)} ║`);
  console.log(`  ║  Demo:   ${(process.env.DEMO_MODE === 'true' ? 'YES (no real money)' : 'NO (real money mode)').padEnd(32)} ║`);
  console.log('  ╚══════════════════════════════════════════╝');
  console.log('');
});

module.exports = { app, server, io };

