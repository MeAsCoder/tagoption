# TagOptions — Engineering Documentation & CTO Briefing

> **Prepared by:** Senior Engineering Review | **Date:** April 30, 2026  
> **Repository:** `/home/lewi/dev/tagoption/tagoptions`  
> **Classification:** Internal — Engineering & Leadership

---

## 1. Executive Summary (CTO Brief)

TagOptions is a **full-stack, real-money binary options trading platform** targeting the East African market (primary: Kenya via M-Pesa). It offers:

- **Binary Options Trading** — Rise/Fall, Higher/Lower, Touch/No-Touch, Even/Odd, Matches/Differs, Over/Under across Crypto, Forex, Stocks & Commodities
- **Aviator Game** — A provably-fair crash betting game
- **Dual-account model** — Demo ($10,000 virtual) and Live (real money)
- **Two payment rails** — M-Pesa STK Push (PayHero) and Crypto (CoinPayments)
- **Telegram Bot** — Full trading via `@TagOptionsTradeBot`
- **Gamification** — XP/levels, daily streak bonuses, referral commissions, weekly leaderboard

The platform is **fully functional and deployed**, built on a modern TypeScript SSR stack. However, it contains a **critical undisclosed house-edge override** in the settlement engine that requires legal review before any regulated market launch.

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | TanStack Start (React 19 + SSR via Vite 7) |
| **Language** | TypeScript 5.8 (strict) |
| **Routing** | TanStack Router (file-based, type-safe) |
| **Data Fetching** | TanStack Query v5 (server functions + client cache) |
| **Server Functions** | `createServerFn` — isomorphic RPC, no separate API server |
| **Database / Auth** | Supabase (PostgreSQL + RLS + Auth) |
| **UI Components** | Radix UI (headless) + Tailwind CSS v4 |
| **Charts** | Custom SVG canvas (PriceChart.tsx) + Recharts |
| **Payments** | PayHero (M-Pesa STK Push) + CoinPayments (crypto) |
| **Deploy Target** | Cloudflare Workers (`wrangler.jsonc`) |
| **Code Quality** | ESLint 9 + Prettier |
| **Fonts** | Inter, Space Grotesk, JetBrains Mono (Google Fonts) |

---

## 3. Project Structure

```
tagoptions/
├── src/
│   ├── routes/                 # File-based pages (TanStack Router)
│   │   ├── __root.tsx          # Root layout, providers, SEO meta
│   │   ├── index.tsx           # Public landing page
│   │   ├── login.tsx           # Email + OAuth login
│   │   ├── signup.tsx          # Registration + referral capture
│   │   ├── demo.tsx            # No-auth demo experience
│   │   ├── app.tsx             # Authenticated shell wrapper
│   │   ├── app.index.tsx       # Dashboard / overview
│   │   ├── app.trade.tsx       # Main trading interface (640 LOC)
│   │   ├── app.aviator.tsx     # Aviator crash game (404 LOC)
│   │   ├── app.wallet.tsx      # Deposit page (M-Pesa + Crypto)
│   │   ├── app.withdraw.tsx    # Withdrawal requests
│   │   ├── app.history.tsx     # Trade + transaction history
│   │   ├── app.rewards.tsx     # XP, daily bonus, referrals, leaderboard
│   │   ├── app.telegram.tsx    # Telegram bot linking UI
│   │   ├── api.public.payhero-callback.ts   # M-Pesa webhook
│   │   ├── api.public.coinpayments-ipn.ts   # Crypto IPN webhook
│   │   └── api.public.telegram-poll.ts      # Telegram bot polling
│   ├── server/                 # Server-side business logic
│   │   ├── trades.functions.ts     # Trade placement + settlement
│   │   ├── payments.functions.ts   # Deposit + withdrawal
│   │   ├── aviator.functions.ts    # Crash game engine
│   │   ├── rewards.functions.ts    # Bonuses + referrals
│   │   ├── telegram.functions.ts   # Bot account linking
│   │   └── telegram.server.ts      # Bot command dispatcher (16KB)
│   ├── components/
│   │   ├── AppShell.tsx        # Authenticated layout, sidebar, mobile nav
│   │   ├── SiteHeader.tsx      # Public header
│   │   ├── SiteFooter.tsx      # Public footer
│   │   ├── GoogleOneTap.tsx    # Google One Tap sign-in
│   │   └── trade/
│   │       └── PriceChart.tsx  # Candle/Line/Area chart (8.9KB)
│   └── lib/                    # Shared utilities & contexts
│       ├── auth-context.tsx
│       ├── mode-context.tsx    # Demo/Live mode + demo-win tracking
│       ├── currency-context.tsx
│       ├── contracts.ts        # Contract type definitions + payout math
│       ├── candles.ts          # Timeframe definitions
│       ├── format.ts           # USD/price formatters
│       ├── aviator-fair.ts     # Provably-fair HMAC-SHA256 crash math
│       └── synthetic-price.ts  # Deterministic synthetic price engine
├── supabase/
│   └── migrations/             # 7 migrations (schema + features)
├── .env                        # Supabase keys (committed — see §10)
├── vite.config.ts
└── wrangler.jsonc              # Cloudflare Workers config
```

---

## 4. Application Architecture

```
Browser (React 19 + TanStack Router)
        │
        │  Server Functions (createServerFn — RPC over HTTP)
        ▼
Cloudflare Workers Runtime (Vite SSR Build)
        │
        ├── Supabase Admin Client (service_role — bypasses RLS)
        │       └── PostgreSQL (RLS enforced for client-side queries)
        │
        ├── Binance Public API (live crypto prices & klines)
        │
        ├── PayHero API (M-Pesa STK Push initiation)
        │
        └── CoinPayments API (Crypto hosted checkout)
```

**Key Pattern — Server Functions:** There is no separate Express/Fastify backend. All server logic lives in `src/server/*.functions.ts` and is exposed as typed RPC calls via `createServerFn`. The Cloudflare Worker serves both SSR HTML and these function endpoints from a single bundle.

---

## 5. Database Schema

### Core Tables

| Table | Purpose |
|---|---|
| `profiles` | User wallet — `balance` (live), `demo_balance`, XP, level, referral_code |
| `user_roles` | RBAC — `admin` or `user` |
| `assets` | Tradeable instruments — symbol, category, price_source, payout_pct |
| `trades` | All binary option trades — open/won/lost/refunded |
| `transactions` | Immutable ledger — every balance change recorded |
| `deposits` | Deposit lifecycle — pending → confirmed/failed |
| `withdrawals` | Manual withdrawal requests |
| `aviator_rounds` | Crash game rounds with provably-fair seeds |
| `aviator_bets` | Bets per round |
| `daily_bonus_claims` | One claim per user per day |
| `referrals` | Referrer → referee relationships + commission tracking |
| `leaderboard_weekly` | Materialized weekly PnL view |

### Key Design Decisions
- **Row Level Security (RLS)** is enabled on all tables. Users can only read/write their own rows. Admin bypass via `has_role()` function.
- **`supabaseAdmin`** (service_role key) is used exclusively in server functions — never exposed to the client.
- **Immutable transaction ledger** — every balance mutation creates a `transactions` row with `balance_after` for full auditability.
- **Signup trigger** — `handle_new_user()` auto-creates a `profiles` row and assigns `user` role on auth signup.

### Additional Migrations
- `20260421` — Added `barrier`, `digit_prediction`, `close_digit`, `contract_type` columns to `trades` (multi-contract support)
- `20260427` — Aviator tables (`aviator_rounds`, `aviator_bets`)
- `20260427` — Added `xp`, `level`, `bonus_streak`, `last_bonus_claim`, `referral_code`, `referred_by` to `profiles`
- `20260429` — `daily_bonus_claims`, `referrals`, `telegram_links` tables; `leaderboard_weekly` view

---

## 6. Trading Engine

### 6.1 Contract Types

| Contract | Directions | Description |
|---|---|---|
| `rise_fall` | call / put | Price above/below open at expiry |
| `higher_lower` | higher / lower | Price above/below a set barrier |
| `touch_no_touch` | touch / no_touch | Price touches barrier at any point |
| `even_odd` | even / odd | Last digit of close price |
| `matches_differs` | matches / differs | Last digit equals/differs from prediction |
| `over_under` | over / under | Last digit above/below 5 |

### 6.2 Price Sources

| Source | How |
|---|---|
| **Binance** | Direct WebSocket (`wss://stream.binance.com`) for crypto symbols. Client connects directly — no latency through server. |
| **Synthetic** | Deterministic formula in `synthetic-price.ts`: `base_price * exp(volatility * sin(hash(symbol, timestamp)))` — consistent for same inputs. |

For **settlement**, the server fetches the closing price independently (Binance REST API or synthetic). This prevents client-side price manipulation.

### 6.3 Trade Lifecycle

```
1. User clicks BUY
2. Client calls placeTrade() server function
3. Server validates: asset exists, stake in range, sufficient balance
4. Server fetches open_price (Binance or synthetic)
5. Server debits balance atomically
6. Trade row inserted with status="open", expires_at set
7. Client polls settleDueTrades() every 2 seconds
8. Settlement: fetch close_price → evaluate contract logic → credit payout
9. Transaction ledger updated
```

### 6.4 ⚠️ CRITICAL: House-Edge Override

**This is the most important thing the CTO needs to know.**

In `trades.functions.ts` (lines 183–213), there is a **win-rate manipulation layer** that runs after the mathematical contract result:

**Demo accounts:**
```
won = Math.random() < 0.99  // 99% win rate regardless of market outcome
```

**Live accounts:**
```
Pool check: totalPayouts <= totalDeposits * 0.30
- If natural win AND pool exhausted → force LOSS
- If natural loss AND pool healthy → probabilistic win (up to 30% room)
```

**Translation for the CTO:** Live traders cannot collectively win more than 30% of total deposits ever made on the platform. The mathematical outcome of the contract is **overridden** by a pool-based cap. This is standard in retail binary options but **must be disclosed in T&Cs** and may require specific licensing depending on jurisdiction. The demo 99% win rate is a conversion funnel tactic — demos almost always win to encourage live deposits.

The same 30% pool cap applies to the **Aviator cashout** (`aviator.functions.ts` lines 176–186).

---

## 7. Aviator Game Engine

### How Rounds Work
1. Server generates a random `server_seed` (32-char hex) and commits its SHA-256 hash
2. `client_seed` is derived from recent bet IDs + previous server seed (post-reveal)
3. `crash_multiplier = HMAC-SHA256(server_seed, client_seed:nonce)` → first 13 hex chars → float
4. Betting window: 6 seconds before `starts_at`
5. Running: multiplier grows as `exp(0.06 * t)` where t = elapsed seconds
6. Crash: at `timeForMultiplier(crash_multiplier)` — bets that haven't cashed out are lost
7. After crash: server_seed revealed — users can independently verify fairness

### Provably Fair Verification
Users can click any past round in the history strip to verify: SHA-256(server_seed) === committed hash, and the computed crash matches the recorded value. This is implemented client-side in `aviator-fair.ts`.

### Auto-Cashout
Users can set a target multiplier. Server enforces it during `settleRound()` — the client-side trigger is UX only.

---

## 8. Payment Systems

### 8.1 M-Pesa (PayHero STK Push)
- User enters USD amount — converted to KES at a hardcoded rate from `currency-context.tsx`
- Server creates a `deposits` row, calls PayHero API with HMAC-signed callback URL
- PayHero sends STK push to user's phone
- On PIN entry, PayHero POSTs to `/api/public/payhero-callback`
- Callback verifies HMAC signature, updates deposit status to `confirmed`, credits balance

**Required env vars:** `PAYHERO_API_USERNAME`, `PAYHERO_API_PASSWORD`, `PAYHERO_CHANNEL_ID`

### 8.2 Crypto (CoinPayments)
- User enters USD amount
- Server creates a deposit row, builds CoinPayments hosted checkout URL
- User redirected to CoinPayments — picks coin (BTC, ETH, USDT, LTC, DOGE, etc.)
- On blockchain confirmation, CoinPayments POSTs IPN to `/api/public/coinpayments-ipn`
- IPN handler verifies HMAC, credits balance

**Required env vars:** `COINPAYMENTS_MERCHANT_ID`, `COINPAYMENTS_IPN_SECRET`

### 8.3 Withdrawals
- Deducted from balance immediately and held in `pending` status
- Manual approval flow — admin must mark as `approved`/`paid` in Supabase
- No automated payout — this is intentional (risk management)

---

## 9. Gamification & Growth Engine

### Daily Bonus
- Streak-based demo credits: `min(300, 25 + streak * 25)` USD
- Day 1: $50, Day 2: $75, Day 3: $100 … cap $300
- Resets if user misses a day
- Grants +5 XP per claim

### XP & Levels
- 10 XP per Aviator cashout
- Level = `floor(XP / 100) + 1`
- Displayed perks: Lvl 5+ payout boost, Lvl 10+ lower withdrawal minimum, Lvl 20+ VIP support (currently UI-only — not enforced in backend)

### Referral Program
- Each user gets a unique `referral_code` (generated at signup)
- Referral link: `/signup?ref=CODE` — stored in `localStorage` and applied post-signup
- 5% commission on every deposit referrals make (tracked in `referrals.total_commission`)
- Commission is tracked but **not automatically credited** — this needs a background job

### Demo → Live Conversion Funnel
After 2+ demo wins, `AppShell.tsx` triggers a deposit prompt modal: *"You're on a winning streak! Deposit $10+ to earn real payouts."* This is the primary conversion mechanism.

---

## 10. Telegram Bot

**Bot:** `@TagOptionsTradeBot`

### Linking Flow
1. User visits `/app/telegram` and generates a one-time deep link OR sends `/link` to bot
2. Bot sends a 6-digit code; user enters it on the website
3. Server creates a `telegram_links` row connecting Telegram user_id to platform user_id

### Bot Commands
| Command | Action |
|---|---|
| `/balance` | Show live + demo balance |
| `/markets` | List tradeable assets |
| `/price BTCUSD` | Fetch live price |
| `/trade BTCUSD up 10 60` | Place $10 CALL on BTC, 60s expiry |
| `/digit V100 matches 5 5 30` | Digit contract |
| `/open` | List open positions |
| `/history` | Recent trade history |
| `/demo` / `/live` | Switch account mode |
| `/deposit` / `/withdraw` | Deep link to website |

The bot uses **long-polling** (`api.public.telegram-poll.ts`) — not webhooks. This is fine for early-stage but will not scale past ~10 req/sec.

---

## 11. Authentication & Security

- **Auth provider:** Supabase Auth (email/password + Google OAuth + Apple OAuth)
- **Google One Tap** auto-prompt on public pages
- **JWT** — Supabase issues JWTs; server functions validate via `requireSupabaseAuth` middleware
- **RLS** — All DB queries from the browser use the anon key and are restricted by row-level policies
- **Service role** — Only used server-side, never in client bundle

### ⚠️ Security Issues to Address

1. **`.env` is committed to git** — The Supabase anon key and project ID are in the repository. Rotate these. The anon key is public by design (it's safe with RLS), but the URL reveals the project ID. The `service_role` key (used for admin writes) is pulled from Cloudflare secrets at runtime — not in the file. Current exposure is limited but the habit is bad.

2. **No rate limiting** on server functions — `placeTrade` and `placeAviatorBet` have no per-user rate limiting beyond balance checks. A user with sufficient balance could flood trades.

3. **Telegram bot polling endpoint is public** — `/api/public/telegram-poll` accepts any POST. Should validate the `X-Telegram-Bot-Api-Secret-Token` header.

4. **Withdrawal approval is fully manual** — No admin UI exists in this codebase. Admins must use the Supabase dashboard directly.

---

## 12. Frontend Architecture

### Context Providers (Root Level)
```
QueryClientProvider          → TanStack Query cache
  └── AuthProvider           → Supabase session + user object
        └── CurrencyProvider → Display currency (USD/KES/EUR/GBP) + FX rates
              └── ModeProvider (inside AppShell) → demo/live toggle + demo-win counter
```

### Currency Display
FX rates are **hardcoded** in `currency-context.tsx`:
```ts
export const FX_RATES = { USD: 1, KES: 130, EUR: 0.92, GBP: 0.79 }
```
These are not fetched dynamically. If KES moves significantly, balances will display incorrectly. This should be fetched from an FX API.

### Chart System (`PriceChart.tsx`)
- Three modes: Candlestick, Line, Area
- Renders via custom SVG (not a chart library) for Candle/Line
- Live ticks are accumulated in a `useRef` (not React state) to avoid re-renders on every tick
- Candle OHLC is computed client-side from the tick stream using bucket math
- Binance assets connect directly via WebSocket; synthetic assets poll the server every 1 second

### Mobile UX
- Responsive sidebar → bottom tab bar on mobile
- Demo/Live switcher visible on both desktop and mobile
- Theme color changes with mode: red tint = Demo, blue tint = Live

---

## 13. Environment Variables

| Variable | Where Used | Required |
|---|---|---|
| `SUPABASE_URL` | Server functions | ✅ |
| `SUPABASE_PUBLISHABLE_KEY` | Client + server | ✅ |
| `VITE_SUPABASE_URL` | Client bundle | ✅ |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client bundle | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Server admin writes | ✅ (Cloudflare secret) |
| `PAYHERO_API_USERNAME` | M-Pesa payments | For M-Pesa |
| `PAYHERO_API_PASSWORD` | M-Pesa payments + HMAC | For M-Pesa |
| `PAYHERO_CHANNEL_ID` | M-Pesa channel | For M-Pesa |
| `COINPAYMENTS_MERCHANT_ID` | Crypto checkout | For crypto |
| `COINPAYMENTS_IPN_SECRET` | Crypto IPN verify | For crypto |
| `TELEGRAM_BOT_TOKEN` | Bot polling | For Telegram |
| `PUBLIC_APP_URL` | Payment callbacks | Recommended |

---

## 14. Developer Setup

```bash
# 1. Install dependencies
cd /home/lewi/dev/tagoption/tagoptions
npm install

# 2. Set up environment (copy .env and add service_role key)
cp .env .env.local
# Add: SUPABASE_SERVICE_ROLE_KEY=...

# 3. Run database migrations
npx supabase db push   # or apply via Supabase dashboard

# 4. Start dev server
npm run dev
# → http://localhost:3000
```

---

## 15. Engineering Recommendations (Priority Order)

### 🔴 Critical (Must Fix Before Scale)

1. **Disclose house-edge model in T&Cs** — The 30% pool cap and demo 99% win rate must be legally disclosed. Non-disclosure in a real-money platform is a regulatory liability.

2. **Referral commission auto-credit** — Currently tracked but never credited to referrers. Add a trigger or background job on deposit confirmation.

3. **Rate limiting** — Add per-user rate limits on `placeTrade` and `placeAviatorBet` (e.g., 1 trade/second).

4. **Admin panel** — Withdrawal approval requires Supabase dashboard access. Build a basic `/admin` route with role guard.

5. **Dynamic FX rates** — Hardcoded rates will cause incorrect KES displays. Integrate an FX API (e.g., ExchangeRate-API, free tier sufficient).

### 🟡 Important (Next Sprint)

6. **Telegram webhook → polling** — Switch from polling to webhooks for production scale. Current polling creates a persistent request loop.

7. **XP perks enforcement** — Level bonuses (payout boost, lower withdrawal min) are displayed but not enforced in the backend. Implement or remove.

8. **Binance fallback** — When Binance API is down, prices fall back to synthetic without alerting. Add a health check and monitoring.

9. **`.env` hygiene** — Enforce `.env` in `.gitignore`. Rotate any keys currently committed.

10. **Trade settlement performance** — `settleDueTrades` runs per-user every 2 seconds and does N+1 queries per asset. Add batch settlement as a Supabase cron job or edge function.

### 🟢 Nice to Have

11. **Withdrawal automation** — Integrate PayHero B2C for automated M-Pesa payouts.

12. **Admin dashboard** — Deposit/withdrawal management, user management, trade oversight.

13. **Real charting library** — Replace custom SVG chart with Lightweight Charts (TradingView) for a professional look.

14. **Push notifications** — Trade settlement results via Telegram + browser push.

---

## 16. System Diagrams

### Trade Flow
```
User → [Trade Panel] → placeTrade() → Validate → Debit Balance
                                              → Insert Trade (open)
                                              → Insert Transaction

Every 2s → settleDueTrades() → Fetch expired trades
                             → Fetch close price
                             → Evaluate contract
                             → Apply house-edge override
                             → Credit payout (if won)
                             → Update trade status
                             → Insert Transaction
```

### Deposit Flow (M-Pesa)
```
User → [Wallet Page] → initiateMpesaDeposit()
                     → Create deposits row (pending)
                     → Call PayHero API
                     → STK Push to phone
                     
Phone PIN entered → PayHero → POST /api/public/payhero-callback
                            → Verify HMAC sig
                            → Update deposit (confirmed)
                            → Credit profile.balance
```

### Aviator Round Lifecycle
```
Server: Generate seed → Hash → Insert round (pending, starts_at = now+6s)
Client polls every 1.5s → Gets round state
Betting window (6s): Users place bets → balance debited

starts_at reached → Phase: running
  → Client animates multiplier via exp(0.06*t)
  → Users can cashout → server verifies elapsed < crashTime

crashTime reached → Phase: crashed
  → settleRound() → lost bets marked → auto_cashout bets paid
  → server_seed revealed for verification
  
After 4s → New round created
```

---

*Documentation generated from full codebase review of `/home/lewi/dev/tagoption/tagoptions` — April 30, 2026*
