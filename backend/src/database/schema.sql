-- ETHIO BINGO Platform Database Schema
-- PostgreSQL

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================
-- USERS
-- =============================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    player_id VARCHAR(12) UNIQUE NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    phone_number VARCHAR(15) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    date_of_birth DATE NOT NULL,
    is_age_verified BOOLEAN DEFAULT FALSE,
    is_phone_verified BOOLEAN DEFAULT FALSE,
    is_kyc_verified BOOLEAN DEFAULT FALSE,
    kyc_document_type VARCHAR(50),
    kyc_document_number VARCHAR(100),
    kyc_document_url VARCHAR(500),
    account_status VARCHAR(20) DEFAULT 'active' CHECK (account_status IN ('active','suspended','banned','pending_verification')),
    role VARCHAR(20) DEFAULT 'player' CHECK (role IN ('player','agent','admin','superadmin')),
    self_excluded BOOLEAN DEFAULT FALSE,
    self_exclusion_until TIMESTAMP,
    spending_limit_daily DECIMAL(12,2),
    spending_limit_weekly DECIMAL(12,2),
    spending_limit_monthly DECIMAL(12,2),
    avatar_url VARCHAR(500),
    referred_by UUID REFERENCES users(id),
    last_login TIMESTAMP,
    login_attempts INTEGER DEFAULT 0,
    locked_until TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number);
CREATE INDEX IF NOT EXISTS idx_users_player_id ON users(player_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- =============================================
-- OTP VERIFICATION
-- =============================================
CREATE TABLE IF NOT EXISTS otp_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone_number VARCHAR(15) NOT NULL,
    otp_code VARCHAR(6) NOT NULL,
    purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('registration','login','withdrawal','kyc')),
    is_used BOOLEAN DEFAULT FALSE,
    expires_at TIMESTAMP NOT NULL,
    attempts INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_tokens(phone_number);

-- =============================================
-- WALLETS
-- =============================================
CREATE TABLE IF NOT EXISTS wallets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    available_balance DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (available_balance >= 0),
    locked_balance DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (locked_balance >= 0),
    pending_deposit DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (pending_deposit >= 0),
    total_deposited DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (total_deposited >= 0),
    total_withdrawn DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (total_withdrawn >= 0),
    total_winnings DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (total_winnings >= 0),
    total_wagered DECIMAL(12,2) DEFAULT 0.00 NOT NULL CHECK (total_wagered >= 0),
    currency VARCHAR(3) DEFAULT 'ETB',
    is_demo BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallets_user ON wallets(user_id);

-- =============================================
-- WALLET TRANSACTIONS
-- =============================================
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    idempotency_key VARCHAR(100) UNIQUE NOT NULL,
    wallet_id UUID NOT NULL REFERENCES wallets(id),
    user_id UUID NOT NULL REFERENCES users(id),
    transaction_type VARCHAR(30) NOT NULL CHECK (transaction_type IN (
        'deposit','withdrawal','game_entry','prize_win',
        'refund','bonus','adjustment','demo_credit','platform_commission'
    )),
    amount DECIMAL(12,2) NOT NULL,
    balance_before DECIMAL(12,2) NOT NULL,
    balance_after DECIMAL(12,2) NOT NULL,
    reference_id UUID,
    reference_type VARCHAR(30),
    description TEXT,
    status VARCHAR(20) DEFAULT 'completed' CHECK (status IN ('pending','completed','failed','reversed')),
    is_demo BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_wallet ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_type ON wallet_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_created ON wallet_transactions(created_at);

DO $$
DECLARE
    c_name text;
BEGIN
    SELECT conname INTO c_name
    FROM pg_constraint
    WHERE conrelid = 'wallet_transactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%transaction_type%';

    IF c_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE wallet_transactions DROP CONSTRAINT %I', c_name);
    END IF;

    ALTER TABLE wallet_transactions
      ADD CONSTRAINT wallet_transactions_transaction_type_check
      CHECK (transaction_type IN (
        'deposit','withdrawal','game_entry','prize_win',
        'refund','bonus','adjustment','demo_credit','platform_commission'
      ));
END $$;

-- =============================================
-- AGENTS
-- =============================================
CREATE TABLE IF NOT EXISTS agents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id),
    agent_code VARCHAR(10) UNIQUE NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    phone_number VARCHAR(15) NOT NULL,
    payment_instructions TEXT NOT NULL,
    payment_method VARCHAR(50) NOT NULL,
    payment_account VARCHAR(100) NOT NULL,
    operational_balance DECIMAL(12,2) DEFAULT 0.00 CHECK (operational_balance >= 0),
    total_processed DECIMAL(12,2) DEFAULT 0.00,
    is_active BOOLEAN DEFAULT TRUE,
    is_online BOOLEAN DEFAULT FALSE,
    daily_limit DECIMAL(12,2) DEFAULT 50000.00,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agents_active ON agents(is_active);
CREATE INDEX IF NOT EXISTS idx_agents_code ON agents(agent_code);

-- =============================================
-- DEPOSITS
-- =============================================
CREATE TABLE IF NOT EXISTS deposits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    idempotency_key VARCHAR(100) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    agent_id UUID REFERENCES agents(id),
    amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(50) NOT NULL,
    payment_reference VARCHAR(200),
    receipt_url VARCHAR(500),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','under_review','approved','rejected','cancelled')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMP,
    rejection_reason TEXT,
    wallet_transaction_id UUID REFERENCES wallet_transactions(id),
    is_demo BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_agent ON deposits(agent_id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status);
CREATE INDEX IF NOT EXISTS idx_deposits_created ON deposits(created_at);

-- =============================================
-- WITHDRAWALS
-- =============================================
CREATE TABLE IF NOT EXISTS withdrawals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    idempotency_key VARCHAR(100) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    agent_id UUID REFERENCES agents(id),
    amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(50) NOT NULL,
    payment_account VARCHAR(200) NOT NULL,
    account_name VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','approved','processing','completed','rejected','cancelled')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMP,
    processed_by UUID REFERENCES users(id),
    processed_at TIMESTAMP,
    transaction_reference VARCHAR(200),
    rejection_reason TEXT,
    wallet_transaction_id UUID REFERENCES wallet_transactions(id),
    is_demo BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES agents(id);

CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_agent ON withdrawals(agent_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);

-- =============================================
-- BINGO ROOMS
-- =============================================
CREATE TABLE IF NOT EXISTS bingo_rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(50) UNIQUE NOT NULL,
    tier VARCHAR(20) NOT NULL CHECK (tier IN ('bronze','silver','gold','diamond')),
    entry_fee DECIMAL(12,2) NOT NULL CHECK (entry_fee > 0),
    min_players INTEGER DEFAULT 2 NOT NULL,
    max_players INTEGER DEFAULT 100 NOT NULL,
    number_call_interval_seconds INTEGER DEFAULT 5,
    platform_commission_percent DECIMAL(5,2) DEFAULT 15.00,
    prize_distribution_percent DECIMAL(5,2) DEFAULT 85.00,
    winning_patterns JSONB DEFAULT '["horizontal","vertical","diagonal","full_house","four_corners"]',
    is_active BOOLEAN DEFAULT TRUE,
    is_demo BOOLEAN DEFAULT FALSE,
    display_color VARCHAR(20) DEFAULT '#FFD700',
    description TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- =============================================
-- GAME SESSIONS
-- =============================================
CREATE TABLE IF NOT EXISTS game_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id UUID NOT NULL REFERENCES bingo_rooms(id),
    session_code VARCHAR(20) UNIQUE NOT NULL,
    status VARCHAR(20) DEFAULT 'waiting' CHECK (status IN ('waiting','starting','active','completed','cancelled')),
    total_players INTEGER DEFAULT 0,
    total_prize_pool DECIMAL(12,2) DEFAULT 0.00,
    platform_commission DECIMAL(12,2) DEFAULT 0.00,
    winner_prize DECIMAL(12,2) DEFAULT 0.00,
    called_numbers INTEGER[] DEFAULT '{}',
    current_number INTEGER,
    numbers_called_count INTEGER DEFAULT 0,
    started_at TIMESTAMP,
    ended_at TIMESTAMP,
    duration_seconds INTEGER,
    is_demo BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_room ON game_sessions(room_id);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON game_sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_created ON game_sessions(created_at);

-- =============================================
-- GAME PARTICIPANTS
-- =============================================
CREATE TABLE IF NOT EXISTS game_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES game_sessions(id),
    user_id UUID NOT NULL REFERENCES users(id),
    card_id UUID,
    card_number INTEGER,
    entry_fee_paid DECIMAL(12,2) NOT NULL,
    wallet_transaction_id UUID REFERENCES wallet_transactions(id),
    is_winner BOOLEAN DEFAULT FALSE,
    prize_won DECIMAL(12,2) DEFAULT 0.00,
    prize_transaction_id UUID REFERENCES wallet_transactions(id),
    bingo_called_at TIMESTAMP,
    marked_numbers INTEGER[] DEFAULT '{}',
    auto_mark BOOLEAN DEFAULT TRUE,
    is_demo BOOLEAN DEFAULT FALSE,
    joined_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(session_id, user_id)
);

ALTER TABLE game_participants ADD COLUMN IF NOT EXISTS card_number INTEGER;

CREATE INDEX IF NOT EXISTS idx_participants_session ON game_participants(session_id);
CREATE INDEX IF NOT EXISTS idx_participants_user ON game_participants(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_session_card ON game_participants(session_id, card_number) WHERE card_number IS NOT NULL;

-- =============================================
-- BINGO CARDS
-- =============================================
CREATE TABLE IF NOT EXISTS bingo_cards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES game_sessions(id),
    user_id UUID NOT NULL REFERENCES users(id),
    participant_id UUID NOT NULL REFERENCES game_participants(id),
    card_numbers JSONB NOT NULL,
    -- Format: {"B":[n1,n2,n3,n4,n5],"I":[...],"N":[...],"G":[...],"O":[...]}
    -- N[2] = FREE space
    is_winner BOOLEAN DEFAULT FALSE,
    winning_pattern VARCHAR(30),
    validated_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(session_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_cards_session ON bingo_cards(session_id);
CREATE INDEX IF NOT EXISTS idx_cards_user ON bingo_cards(user_id);

-- =============================================
-- WINNERS
-- =============================================
CREATE TABLE IF NOT EXISTS winners (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES game_sessions(id),
    user_id UUID NOT NULL REFERENCES users(id),
    card_id UUID NOT NULL REFERENCES bingo_cards(id),
    winning_pattern VARCHAR(30) NOT NULL,
    numbers_called_at_win INTEGER NOT NULL,
    prize_amount DECIMAL(12,2) NOT NULL,
    wallet_transaction_id UUID REFERENCES wallet_transactions(id),
    is_validated BOOLEAN DEFAULT FALSE,
    validated_at TIMESTAMP,
    is_demo BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_winners_session ON winners(session_id);
CREATE INDEX IF NOT EXISTS idx_winners_user ON winners(user_id);

-- =============================================
-- PRIZE DISTRIBUTIONS
-- =============================================
CREATE TABLE IF NOT EXISTS prize_distributions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES game_sessions(id),
    total_entry_fees DECIMAL(12,2) NOT NULL,
    platform_commission_percent DECIMAL(5,2) NOT NULL,
    platform_commission_amount DECIMAL(12,2) NOT NULL,
    prize_pool DECIMAL(12,2) NOT NULL,
    winners_count INTEGER NOT NULL,
    prize_per_winner DECIMAL(12,2) NOT NULL,
    is_distributed BOOLEAN DEFAULT FALSE,
    distributed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
);

-- =============================================
-- AUDIT LOGS
-- =============================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    old_value JSONB,
    new_value JSONB,
    ip_address INET,
    user_agent TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- =============================================
-- ADMIN NOTIFICATIONS
-- =============================================
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id),
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(30) DEFAULT 'info' CHECK (type IN ('info','success','warning','error','game')),
    is_read BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read);

-- =============================================
-- PLATFORM SETTINGS
-- =============================================
CREATE TABLE IF NOT EXISTS platform_settings (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- =============================================
-- TRIGGERS: auto-update updated_at
-- =============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_wallets_updated_at ON wallets;
CREATE TRIGGER update_wallets_updated_at BEFORE UPDATE ON wallets FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_deposits_updated_at ON deposits;
CREATE TRIGGER update_deposits_updated_at BEFORE UPDATE ON deposits FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_withdrawals_updated_at ON withdrawals;
CREATE TRIGGER update_withdrawals_updated_at BEFORE UPDATE ON withdrawals FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_agents_updated_at ON agents;
CREATE TRIGGER update_agents_updated_at BEFORE UPDATE ON agents FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_rooms_updated_at ON bingo_rooms;
CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON bingo_rooms FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_sessions_updated_at ON game_sessions;
CREATE TRIGGER update_sessions_updated_at BEFORE UPDATE ON game_sessions FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- =============================================
-- PASSWORD RESET TOKENS
-- =============================================
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL,
    is_used BOOLEAN DEFAULT FALSE,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id);

-- =============================================
-- KENO ROUNDS
-- =============================================
CREATE TABLE IF NOT EXISTS keno_rounds (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    round_number SERIAL UNIQUE,
    status VARCHAR(20) DEFAULT 'betting' CHECK (status IN ('betting','drawing','completed','cancelled')),
    betting_ends_at TIMESTAMP NOT NULL,
    drawn_numbers INTEGER[] DEFAULT '{}',
    total_tickets INTEGER DEFAULT 0,
    total_staked DECIMAL(12,2) DEFAULT 0.00,
    total_payout DECIMAL(12,2) DEFAULT 0.00,
    is_demo BOOLEAN DEFAULT FALSE,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_keno_rounds_status ON keno_rounds(status);
CREATE INDEX IF NOT EXISTS idx_keno_rounds_created ON keno_rounds(created_at);

-- =============================================
-- KENO TICKETS
-- =============================================
CREATE TABLE IF NOT EXISTS keno_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    round_id UUID NOT NULL REFERENCES keno_rounds(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id),
    selected_numbers INTEGER[] NOT NULL,
    spots INTEGER NOT NULL CHECK (spots >= 1 AND spots <= 10),
    stake DECIMAL(12,2) NOT NULL CHECK (stake >= 10 AND stake <= 5000),
    matched_numbers INTEGER[] DEFAULT '{}',
    matches_count INTEGER DEFAULT 0,
    multiplier DECIMAL(10,2) DEFAULT 0.00,
    payout DECIMAL(12,2) DEFAULT 0.00,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','won','lost','refunded')),
    wallet_transaction_id UUID REFERENCES wallet_transactions(id),
    payout_transaction_id UUID REFERENCES wallet_transactions(id),
    is_demo BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_keno_tickets_round ON keno_tickets(round_id);
CREATE INDEX IF NOT EXISTS idx_keno_tickets_user ON keno_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_keno_tickets_created ON keno_tickets(created_at);
