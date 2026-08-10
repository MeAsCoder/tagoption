// Server-only Telegram helpers and command logic.
// Reuses the same DB / business logic as the website (placeTrade, profiles, deposits).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { syntheticPrice } from "@/lib/synthetic-price";

const GATEWAY = "https://connector-gateway.lovable.dev/telegram";

export type TgUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; username?: string; first_name?: string };
    chat: { id: number; type: string };
    text?: string;
    entities?: Array<{ type: string }>;
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string };
    message?: { chat: { id: number }; message_id: number };
    data: string;
  };
};

function gatewayHeaders(): Record<string, string> {
  const lov = process.env.LOVABLE_API_KEY;
  const tg = process.env.TELEGRAM_API_KEY;
  if (!lov) throw new Error("LOVABLE_API_KEY missing");
  if (!tg) throw new Error("TELEGRAM_API_KEY missing");
  return {
    Authorization: `Bearer ${lov}`,
    "X-Connection-Api-Key": tg,
    "Content-Type": "application/json",
  };
}

export async function tgCall<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${GATEWAY}/${method}`, { method: "POST", headers: gatewayHeaders(), body: JSON.stringify(body) });
  const j = (await r.json()) as { ok: boolean; result: T; description?: string };
  if (!r.ok || !j.ok) throw new Error(`Telegram ${method} failed: ${j.description ?? r.status}`);
  return j.result;
}

export async function sendMessage(chat_id: number, text: string, extra: Record<string, unknown> = {}): Promise<void> {
  try {
    await tgCall("sendMessage", { chat_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });
  } catch (e) {
    console.error("sendMessage failed:", e);
  }
}

// ===== Account linking =====
export async function findLinkedUser(telegram_user_id: number): Promise<{ user_id: string; default_account_type: "live" | "demo" } | null> {
  const { data } = await supabaseAdmin
    .from("telegram_links")
    .select("user_id, default_account_type")
    .eq("telegram_user_id", telegram_user_id)
    .maybeSingle();
  return data ? { user_id: data.user_id, default_account_type: data.default_account_type as "live" | "demo" } : null;
}

export async function generateLinkCode(telegram_user_id: number, telegram_chat_id: number, telegram_username?: string): Promise<string> {
  // Generate a unique 6-digit code
  for (let i = 0; i < 5; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const { error } = await supabaseAdmin.from("telegram_link_codes").insert({
      code, telegram_user_id, telegram_chat_id, telegram_username,
    });
    if (!error) return code;
  }
  throw new Error("Could not allocate code, try again.");
}

// ===== Bot commands =====
const HELP = `<b>TagOptions Trading Bot</b>

<b>Account</b>
/start — welcome
/link — link this Telegram to your TagOptions account
/unlink — disconnect
/balance — show live + demo balance

<b>Trading</b>
/markets — list available assets
/price BTCUSD — get live price
/trade BTCUSD up 10 60 — buy CALL of $10 expiring in 60s
/trade BTCUSD down 10 60 — buy PUT
/digit V100 matches 5 5 30 — match digit 5, $5 stake, 30s
/open — show open trades
/history — last 10 settled

<b>Mode</b>
/demo — switch default account to DEMO
/live — switch default account to LIVE

<b>Money</b>
/deposit — get a deposit link (USD or M-Pesa)
/withdraw — request withdrawal

Type /help anytime.`;

export async function handleUpdate(u: TgUpdate, baseUrl: string): Promise<void> {
  // log first
  try {
    await supabaseAdmin.from("telegram_messages").upsert({
      update_id: u.update_id,
      telegram_user_id: u.message?.from?.id ?? u.callback_query?.from.id ?? null,
      chat_id: u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? null,
      text: u.message?.text ?? null,
      raw_update: u,
    }, { onConflict: "update_id" });
  } catch (e) { console.error("log update failed", e); }

  if (u.callback_query) {
    await handleCallback(u.callback_query, baseUrl);
    return;
  }
  const m = u.message;
  if (!m || !m.text) return;
  const chat_id = m.chat.id;
  const tg_user_id = m.from?.id;
  if (!tg_user_id) return;

  const text = m.text.trim();
  const [cmdRaw, ...args] = text.split(/\s+/);
  const cmd = cmdRaw.toLowerCase().split("@")[0];

  if (cmd === "/start") {
    // /start link_<token> deep link from website (token = the 6-digit code OR a generated one)
    const arg = args[0];
    if (arg && arg.startsWith("link_")) {
      const code = arg.slice(5);
      const linked = await consumeLinkCodeByToken(code, tg_user_id, chat_id, m.from?.username);
      if (linked) {
        await sendMessage(chat_id, `✅ Linked to your account. Try /balance`);
        return;
      } else {
        await sendMessage(chat_id, `⚠️ That link is invalid or expired. Use /link to generate a new code.`);
      }
    }
    await sendMessage(chat_id,
      `👋 Welcome to <b>TagOptions Trading Bot</b>!\n\n` +
      `Trade options on crypto, forex, and synthetic indices — same balance, same wallet as the website.\n\n` +
      HELP);
    return;
  }

  if (cmd === "/help") { await sendMessage(chat_id, HELP); return; }

  if (cmd === "/link") {
    const linked = await findLinkedUser(tg_user_id);
    if (linked) { await sendMessage(chat_id, `Already linked. /unlink to disconnect.`); return; }
    const code = await generateLinkCode(tg_user_id, chat_id, m.from?.username);
    await sendMessage(chat_id,
      `🔗 Your one-time link code: <code>${code}</code>\n\n` +
      `Open the website → <b>Settings → Telegram</b> and paste this code.\n` +
      `Or visit: ${baseUrl}/app?tg_code=${code}\n\nCode expires in 10 minutes.`);
    return;
  }

  if (cmd === "/unlink") {
    await supabaseAdmin.from("telegram_links").delete().eq("telegram_user_id", tg_user_id);
    await sendMessage(chat_id, `🔓 Telegram unlinked.`);
    return;
  }

  // === All commands below require a link ===
  const linked = await findLinkedUser(tg_user_id);
  if (!linked) {
    await sendMessage(chat_id, `🔒 Not linked yet. Send /link to connect your account.`);
    return;
  }
  const userId = linked.user_id;
  const defaultMode = linked.default_account_type;

  if (cmd === "/demo" || cmd === "/live") {
    const m2: "demo" | "live" = cmd === "/demo" ? "demo" : "live";
    await supabaseAdmin.from("telegram_links").update({ default_account_type: m2 }).eq("user_id", userId);
    await sendMessage(chat_id, `Default account: <b>${m2.toUpperCase()}</b>`);
    return;
  }

  if (cmd === "/balance") {
    const { data: p } = await supabaseAdmin.from("profiles").select("balance, demo_balance, display_name").eq("id", userId).single();
    await sendMessage(chat_id,
      `<b>${p?.display_name ?? "Trader"}</b>\n` +
      `💎 Live:  $${Number(p?.balance ?? 0).toFixed(2)}\n` +
      `🎮 Demo:  $${Number(p?.demo_balance ?? 0).toFixed(2)}\n\n` +
      `Default: <b>${defaultMode.toUpperCase()}</b>`);
    return;
  }

  if (cmd === "/markets") {
    const { data: assets } = await supabaseAdmin.from("assets").select("symbol,name,category,payout_pct").eq("active", true).order("category");
    const lines = (assets ?? []).map((a) => `• <code>${a.symbol}</code> — ${a.name} (${a.payout_pct}%)`);
    await sendMessage(chat_id, `<b>Markets</b>\n${lines.join("\n")}`);
    return;
  }

  if (cmd === "/price") {
    const sym = (args[0] ?? "").toUpperCase();
    if (!sym) { await sendMessage(chat_id, "Usage: /price BTCUSD"); return; }
    const price = await fetchPrice(sym);
    if (price === null) { await sendMessage(chat_id, `Unknown asset: ${sym}`); return; }
    await sendMessage(chat_id, `<b>${sym}</b>: <code>${price.toFixed(8).replace(/0+$/,"").replace(/\.$/,"")}</code>`);
    return;
  }

  if (cmd === "/trade") {
    // /trade SYM up|down stake expirySec
    const [symRaw, dirRaw, stakeRaw, expRaw] = args;
    const sym = (symRaw ?? "").toUpperCase();
    const dir = (dirRaw ?? "").toLowerCase();
    const stake = Number(stakeRaw);
    const exp = Number(expRaw);
    if (!sym || !["up","down","call","put","rise","fall"].includes(dir) || !(stake > 0) || !(exp >= 15 && exp <= 3600)) {
      await sendMessage(chat_id, `Usage: <code>/trade BTCUSD up 10 60</code>\nDirection: up/down. Stake in USD. Expiry 15–3600s.`);
      return;
    }
    const direction = (dir === "up" || dir === "call" || dir === "rise") ? "call" : "put";
    await placeBotTrade(chat_id, userId, defaultMode, sym, "rise_fall", direction, stake, exp);
    return;
  }

  if (cmd === "/digit") {
    // /digit V100 matches 5 5 30
    const [symRaw, modeRaw, digitRaw, stakeRaw, expRaw] = args;
    const sym = (symRaw ?? "").toUpperCase();
    const mode = (modeRaw ?? "").toLowerCase();
    const digit = Number(digitRaw);
    const stake = Number(stakeRaw);
    const exp = Number(expRaw);
    if (!sym || !["matches","differs"].includes(mode) || !(digit >= 0 && digit <= 9) || !(stake > 0) || !(exp >= 15 && exp <= 3600)) {
      await sendMessage(chat_id, `Usage: <code>/digit V100 matches 5 10 30</code>`);
      return;
    }
    await placeBotTrade(chat_id, userId, defaultMode, sym, "matches_differs", mode as "matches" | "differs", stake, exp, digit);
    return;
  }

  if (cmd === "/open") {
    const { data: trades } = await supabaseAdmin.from("trades").select("*").eq("user_id", userId).eq("status", "open").order("expires_at").limit(20);
    if (!trades || trades.length === 0) { await sendMessage(chat_id, "No open trades."); return; }
    const lines = trades.map((t) => {
      const remain = Math.max(0, Math.ceil((new Date(t.expires_at).getTime() - Date.now()) / 1000));
      return `• ${t.asset_symbol} · ${t.direction.toUpperCase()} · $${Number(t.stake).toFixed(2)} · ${remain}s`;
    });
    await sendMessage(chat_id, `<b>Open trades</b>\n${lines.join("\n")}`);
    return;
  }

  if (cmd === "/history") {
    const { data: trades } = await supabaseAdmin.from("trades").select("*").eq("user_id", userId).neq("status", "open").order("settled_at", { ascending: false }).limit(10);
    if (!trades || trades.length === 0) { await sendMessage(chat_id, "No history yet."); return; }
    const lines = trades.map((t) => {
      const pnl = t.status === "won" ? `+$${(Number(t.payout_amount) - Number(t.stake)).toFixed(2)} ✅` : t.status === "refunded" ? "↩️ refund" : `-$${Number(t.stake).toFixed(2)} ❌`;
      return `• ${t.asset_symbol} ${t.direction} · ${pnl}`;
    });
    await sendMessage(chat_id, `<b>Last 10 trades</b>\n${lines.join("\n")}`);
    return;
  }

  if (cmd === "/deposit") {
    await sendMessage(chat_id,
      `💰 <b>Deposit</b>\nOpen the wallet on the website to deposit via M-Pesa or crypto:\n${baseUrl}/app/wallet\n\n` +
      `Deposits reflect instantly here — try /balance after.`);
    return;
  }

  if (cmd === "/withdraw") {
    await sendMessage(chat_id,
      `🏧 <b>Withdraw</b>\nRequest withdrawals on the website:\n${baseUrl}/app/withdraw`);
    return;
  }

  await sendMessage(chat_id, `Unknown command. Send /help`);
}

async function handleCallback(_cb: NonNullable<TgUpdate["callback_query"]>, _baseUrl: string): Promise<void> {
  // Reserved for inline buttons (future).
}

async function fetchPrice(symbol: string): Promise<number | null> {
  const { data: asset } = await supabaseAdmin.from("assets").select("*").eq("symbol", symbol).eq("active", true).maybeSingle();
  if (!asset) return null;
  if (asset.price_source === "binance" && asset.binance_symbol) {
    try {
      const r = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${asset.binance_symbol}`, { signal: AbortSignal.timeout(5000) });
      if (r.ok) {
        const j = (await r.json()) as { price: string };
        const p = Number(j.price);
        if (Number.isFinite(p) && p > 0) return p;
      }
    } catch { /* fall through */ }
  }
  return syntheticPrice(symbol, Number(asset.base_price), Number(asset.volatility), Date.now());
}

async function placeBotTrade(
  chat_id: number, userId: string, mode: "live" | "demo",
  sym: string, contract: "rise_fall" | "matches_differs",
  direction: "call" | "put" | "matches" | "differs",
  stake: number, expirySec: number, digit?: number,
): Promise<void> {
  const { data: asset } = await supabaseAdmin.from("assets").select("*").eq("symbol", sym).eq("active", true).maybeSingle();
  if (!asset) { await sendMessage(chat_id, `Unknown asset: ${sym}`); return; }
  if (stake < Number(asset.min_stake) || stake > Number(asset.max_stake)) {
    await sendMessage(chat_id, `Stake must be $${asset.min_stake}–$${asset.max_stake}`);
    return;
  }
  const balField = mode === "live" ? "balance" : "demo_balance";
  const { data: prof } = await supabaseAdmin.from("profiles").select(balField).eq("id", userId).single();
  const cur = Number((prof as Record<string, unknown>)?.[balField] ?? 0);
  if (cur < stake) {
    await sendMessage(chat_id, mode === "live" ? `❌ Insufficient live balance. /deposit to fund.` : `❌ Insufficient demo balance.`);
    return;
  }
  const open_price = (await fetchPrice(sym)) ?? Number(asset.base_price);
  // payout multiplier (matches digits = 800%, others 85%)
  const payoutPct = contract === "matches_differs" && direction === "matches" ? 800
    : contract === "matches_differs" && direction === "differs" ? 11
    : Number(asset.payout_pct);
  const newBal = +(cur - stake).toFixed(2);
  await supabaseAdmin.from("profiles").update(mode === "live" ? { balance: newBal } : { demo_balance: newBal }).eq("id", userId);
  const { data: trade, error: terr } = await supabaseAdmin.from("trades").insert({
    user_id: userId, account_type: mode, asset_symbol: sym, direction, contract_type: contract,
    digit_prediction: digit ?? null, stake, payout_pct: payoutPct, open_price,
    expires_at: new Date(Date.now() + expirySec * 1000).toISOString(), status: "open",
  }).select().single();
  if (terr || !trade) {
    await supabaseAdmin.from("profiles").update(mode === "live" ? { balance: cur } : { demo_balance: cur }).eq("id", userId);
    await sendMessage(chat_id, `❌ Could not place trade.`); return;
  }
  await supabaseAdmin.from("transactions").insert({
    user_id: userId, account_type: mode, type: "trade_stake", amount: -stake, balance_after: newBal,
    ref_id: trade.id, note: `bot ${contract}:${direction} ${sym}`,
  });
  await sendMessage(chat_id,
    `✅ <b>Placed</b> ${mode.toUpperCase()} ${direction.toUpperCase()} on ${sym}\n` +
    `Stake: $${stake.toFixed(2)} · Expiry: ${expirySec}s · Open: ${open_price.toFixed(6)}\n` +
    `Payout: ${payoutPct}% · /open to track.`);
}

export async function consumeLinkCodeByToken(
  code: string, telegram_user_id: number, telegram_chat_id: number, telegram_username?: string,
): Promise<boolean> {
  // For deep-link from the website (user already authed there): the website creates the code and stores
  // user_id in consumed_by upfront, then we match here. For /link in bot first: code exists with no user;
  // user enters it on website which sets consumed_by.
  const { data: row } = await supabaseAdmin
    .from("telegram_link_codes").select("*").eq("code", code).maybeSingle();
  if (!row) return false;
  if (new Date(row.expires_at).getTime() < Date.now()) return false;
  if (!row.consumed_by) {
    // Update bot side info
    await supabaseAdmin.from("telegram_link_codes").update({
      telegram_user_id, telegram_chat_id, telegram_username,
    }).eq("code", code);
    return false; // user still needs to confirm on website
  }
  // Both sides present → finalize the link
  await supabaseAdmin.from("telegram_links").upsert({
    user_id: row.consumed_by,
    telegram_user_id,
    telegram_chat_id,
    telegram_username,
  }, { onConflict: "user_id" });
  await supabaseAdmin.from("telegram_link_codes").delete().eq("code", code);
  return true;
}
