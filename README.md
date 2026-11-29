# ETHIO BINGO — Full-Stack Multiplayer Bingo Platform

> ⚠️ **DEMO MODE** — All transactions are simulated. Do not enable real-money mode without valid Ethiopian gambling licenses and payment-provider authorization.

---

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 · Tailwind CSS · Framer Motion · Zustand |
| Backend | Node.js · Express · Socket.IO |
| Database | PostgreSQL |
| Auth | JWT + bcrypt |
| Real-time | Socket.IO WebSockets |

---

## Prerequisites

- Node.js 18+
- PostgreSQL 14+ (running locally or remote)
- npm 9+

---

## 1 — Database Setup

```sql
-- In psql or pgAdmin, create the database:
CREATE DATABASE ethio_bingo;
```

Then run migrations and seed:

```bash
cd backend
npm install
npm run db:migrate
npm run db:seed
```

Seed creates:
- **Admin** → phone `+251900000000` / password `Admin@123456`
- **Agent** → phone `+251911000001` / password `Agent@123456`
- 4 Bingo rooms (Bronze 20 ETB · Silver 50 ETB · Gold 100 ETB · Diamond 500 ETB)

---

## 2 — Backend

```bash
cd backend
cp .env.example .env        # already created as .env — edit DB_PASSWORD
npm install
npm run dev                 # starts on http://localhost:5000
```

---

## 3 — Frontend

```bash
cd frontend
npm install
npm run dev                 # starts on http://localhost:3000
```

---

## 4 — Key URLs

| URL | Description |
|-----|-------------|
| http://localhost:3000 | Home / landing page |
| http://localhost:3000/login | Player login |
| http://localhost:3000/register | Player registration |
| http://localhost:3000/dashboard | Player dashboard |
| http://localhost:3000/rooms | Bingo game rooms |
| http://localhost:3000/game/active | Active game session |
| http://localhost:3000/wallet | Wallet & transactions |
| http://localhost:3000/profile | Player profile |
| http://localhost:3000/admin | Admin dashboard |
| http://localhost:3000/agent | Agent panel |
| http://localhost:5000/api/health | Backend health check |

---

## 5 — Architecture Overview

```
Player registers → verifies phone via OTP → wallet created
Player deposits → selects agent → agent verifies & approves → wallet credited
Player joins room → entry fee debited → bingo card issued via WebSocket
Numbers called (cryptographic RNG, server-side) → players mark cards
Player calls BINGO → server validates card → prize credited atomically
Player withdraws → admin approves → funds debited & paid out
```

---

## 6 — Roles

| Role | Access |
|------|--------|
| `player` | Dashboard, rooms, wallet, profile |
| `agent` | Agent panel — review & approve deposits |
| `admin` | Full admin dashboard |
| `superadmin` | Admin + settings management |

---

## 7 — Security Features

- JWT authentication (httpOnly recommended in production)
- bcrypt password hashing (rounds=12)
- Server-side Bingo validation — client cannot fake wins
- Cryptographic RNG (Node.js `crypto`) for card generation and number calling
- Atomic wallet transactions with idempotency keys
- Rate limiting on all API routes, stricter on auth endpoints
- Role-based middleware on every protected route
- Audit log for all sensitive actions
- Self-exclusion and responsible gaming tools

---

## 8 — Going Live Checklist

- [ ] Obtain Ethiopian gambling / gaming license
- [ ] Get approval from CBE / Telebirr / payment provider for financial transactions
- [ ] Set `DEMO_MODE=false` in `.env`
- [ ] Replace JWT_SECRET with a secure random 64-char string
- [ ] Enable HTTPS (TLS) on both servers
- [ ] Move to production PostgreSQL with strong password
- [ ] Set up proper SMS provider for OTP (Twilio, Afro SMS, etc.)
- [ ] Configure WAF / DDoS protection
- [ ] Set up database backups
- [ ] Review and tighten CORS origin to production domain
