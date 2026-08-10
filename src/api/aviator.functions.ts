import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { computeCrash, sha256Hex, randomHex, timeForMultiplier } from "@/lib/aviator-fair";

const ROUND_DURATION_AFTER_CRASH_MS = 4000; // brief pause for cashout review
const BETTING_WINDOW_MS = 6000;              // window before liftoff

// Get or create the "current" round (one always-alive round per server clock).
// Round phases derive from timestamps:
//   - betting: now < starts_at
//   - running: starts_at <= now < starts_at + crashTimeMs
//   - crashed: now >= starts_at + crashTimeMs
// When `crashed_at + 4s` has passed → create the next round.
export const getCurrentRound = createServerFn({ method: "GET" })
  .handler(async () => {
    const { data: latest } = await supabaseAdmin
      .from("aviator_rounds")
      .select("*")
      .order("round_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    const now = Date.now();
    if (latest) {
      const startMs = new Date(latest.starts_at).getTime();
      const crashTimeMs = timeForMultiplier(Number(latest.crash_multiplier));
      const crashedAt = startMs + crashTimeMs;
      const nextRoundAt = crashedAt + ROUND_DURATION_AFTER_CRASH_MS;
      // Mark crashed in DB lazily once we observe it
      if (now >= crashedAt && latest.status !== "crashed") {
        await supabaseAdmin.from("aviator_rounds").update({
          status: "crashed",
          crashed_at: new Date(crashedAt).toISOString(),
        }).eq("id", latest.id);
        // Settle bets that didn't cash out
        await settleRound(latest.id, Number(latest.crash_multiplier));
      }
      if (now < nextRoundAt) {
        // return current (or just-crashed) round, with reveal hidden until crashed
        return publicRound({ ...latest, status: now >= crashedAt ? "crashed" : (now >= startMs ? "running" : "pending") });
      }
    }

    // Need a new round → commit a fresh server seed
    const serverSeed = randomHex(32);
    const serverSeedHash = await sha256Hex(serverSeed);
    // Client seed = hash of last 10 bet ids + previous server seed (after reveal)
    const { data: recentBets } = await supabaseAdmin
      .from("aviator_bets")
      .select("id")
      .order("created_at", { ascending: false })
      .limit(10);
    const clientSeed = await sha256Hex(
      (recentBets ?? []).map((b) => b.id).join("|") + "|" + (latest?.server_seed ?? "genesis"),
    );
    const nonce = (latest?.round_number ?? 0) + 1;
    const crash = await computeCrash(serverSeed, clientSeed, nonce);

    const startsAt = new Date(now + BETTING_WINDOW_MS).toISOString();
    const { data: created, error } = await supabaseAdmin
      .from("aviator_rounds")
      .insert({
        server_seed: serverSeed,
        server_seed_hash: serverSeedHash,
        client_seed: clientSeed,
        nonce,
        crash_multiplier: crash,
        status: "pending",
        starts_at: startsAt,
      })
      .select("*")
      .single();
    if (error || !created) throw new Error(error?.message ?? "failed to create round");
    return publicRound(created);
  });

type RoundRow = {
  id: string;
  round_number: number;
  server_seed: string;
  server_seed_hash: string;
  client_seed: string;
  nonce: number;
  crash_multiplier: string | number;
  status: string;
  starts_at: string;
  crashed_at: string | null;
};
function publicRound(r: RoundRow) {
  const isCrashed = r.status === "crashed";
  return {
    id: r.id,
    round_number: r.round_number,
    server_seed_hash: r.server_seed_hash,
    server_seed: isCrashed ? r.server_seed : null, // reveal only after crash
    client_seed: r.client_seed,
    nonce: r.nonce,
    crash_multiplier: isCrashed ? Number(r.crash_multiplier) : null,
    status: r.status,
    starts_at: r.starts_at,
    crashed_at: r.crashed_at,
  };
}

// ===== Place bet =====
const placeSchema = z.object({
  round_id: z.string().uuid(),
  stake: z.number().positive().max(1_000_000),
  account_type: z.enum(["live", "demo"]),
  auto_cashout: z.number().min(1.01).max(1000).optional(),
});

export const placeAviatorBet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => placeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { data: round } = await supabaseAdmin
      .from("aviator_rounds")
      .select("*")
      .eq("id", data.round_id)
      .single();
    if (!round) throw new Error("Round not found");
    const startMs = new Date(round.starts_at).getTime();
    if (Date.now() >= startMs) throw new Error("Betting window closed");

    const balField = data.account_type === "live" ? "balance" : "demo_balance";
    const { data: prof } = await supabaseAdmin.from("profiles").select(balField).eq("id", userId).single();
    const cur = Number((prof as Record<string, unknown>)?.[balField] ?? 0);
    if (cur < data.stake) {
      throw new Error(data.account_type === "live" ? "Insufficient balance — please deposit" : "Insufficient demo balance");
    }
    const newBal = +(cur - data.stake).toFixed(2);
    const credit = data.account_type === "live" ? { balance: newBal } : { demo_balance: newBal };
    await supabaseAdmin.from("profiles").update(credit).eq("id", userId);

    const { data: bet, error } = await supabaseAdmin.from("aviator_bets").insert({
      round_id: data.round_id,
      user_id: userId,
      account_type: data.account_type,
      stake: data.stake,
      auto_cashout: data.auto_cashout ?? null,
    }).select("*").single();
    if (error || !bet) throw new Error(error?.message ?? "failed to place bet");

    await supabaseAdmin.from("transactions").insert({
      user_id: userId, account_type: data.account_type, type: "trade_stake",
      amount: -data.stake, balance_after: newBal, ref_id: bet.id, note: `Aviator bet`,
    });
    return { bet };
  });

// ===== Cash out =====
const cashSchema = z.object({ bet_id: z.string().uuid() });
export const cashOutAviator = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => cashSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { data: bet } = await supabaseAdmin.from("aviator_bets").select("*").eq("id", data.bet_id).single();
    if (!bet || bet.user_id !== userId) throw new Error("Bet not found");
    if (bet.status !== "placed") throw new Error("Already settled");

    const { data: round } = await supabaseAdmin.from("aviator_rounds").select("*").eq("id", bet.round_id).single();
    if (!round) throw new Error("Round not found");
    const startMs = new Date(round.starts_at).getTime();
    const elapsed = Date.now() - startMs;
    if (elapsed < 0) throw new Error("Round hasn't started");
    const crashMs = timeForMultiplier(Number(round.crash_multiplier));
    if (elapsed >= crashMs) throw new Error("Plane already flew away");

    // House-edge cap (live only): same 30% pool rule as trades
    let mult = +Math.exp(0.06 * (elapsed / 1000)).toFixed(2);
    if (bet.account_type === "live") {
      const [{ data: depAgg }, { data: payAgg }] = await Promise.all([
        supabaseAdmin.from("deposits").select("amount").eq("status", "confirmed"),
        supabaseAdmin.from("transactions").select("amount").eq("type", "trade_payout").eq("account_type", "live"),
      ]);
      const totalDeposits = (depAgg ?? []).reduce((s, d) => s + Number(d.amount), 0);
      const totalPayouts = (payAgg ?? []).reduce((s, p) => s + Number(p.amount), 0);
      const cap = totalDeposits * 0.30;
      const proposed = totalPayouts + Number(bet.stake) * mult;
      if (proposed > cap) mult = 1.0; // cap to no-profit
    }

    const payout = +(Number(bet.stake) * mult).toFixed(2);
    const balField = bet.account_type === "live" ? "balance" : "demo_balance";
    const { data: prof } = await supabaseAdmin.from("profiles").select(balField).eq("id", userId).single();
    const cur = Number((prof as Record<string, unknown>)?.[balField] ?? 0);
    const newBal = +(cur + payout).toFixed(2);
    const credit = bet.account_type === "live" ? { balance: newBal } : { demo_balance: newBal };
    await supabaseAdmin.from("profiles").update(credit).eq("id", userId);

    await supabaseAdmin.from("aviator_bets").update({
      status: "cashed_out",
      cashed_out_at: mult,
      payout,
      settled_at: new Date().toISOString(),
    }).eq("id", bet.id);
    await supabaseAdmin.from("transactions").insert({
      user_id: userId, account_type: bet.account_type, type: "trade_payout",
      amount: payout, balance_after: newBal, ref_id: bet.id, note: `Aviator cashout @ ${mult}x`,
    });

    // XP gain (10 XP per cashout, level up every 100 XP)
    try {
      const { data: pp } = await supabaseAdmin.from("profiles").select("xp,level").eq("id", userId).single();
      const newXp = Number(pp?.xp ?? 0) + 10;
      const newLevel = Math.max(1, Math.floor(newXp / 100) + 1);
      await supabaseAdmin.from("profiles").update({ xp: newXp, level: newLevel }).eq("id", userId);
    } catch { /* non-fatal */ }
    return { payout, multiplier: mult };
  });

async function settleRound(roundId: string, _crashMult: number) {
  const { data: openBets } = await supabaseAdmin
    .from("aviator_bets")
    .select("*")
    .eq("round_id", roundId)
    .eq("status", "placed");
  for (const b of openBets ?? []) {
    // auto_cashout: if set and < crash, treat as cashed_out at that multiplier
    if (b.auto_cashout && Number(b.auto_cashout) < _crashMult) {
      const mult = Number(b.auto_cashout);
      const payout = +(Number(b.stake) * mult).toFixed(2);
      const balField = b.account_type === "live" ? "balance" : "demo_balance";
      const { data: prof } = await supabaseAdmin.from("profiles").select(balField).eq("id", b.user_id).single();
      const cur = Number((prof as Record<string, unknown>)?.[balField] ?? 0);
      const newBal = +(cur + payout).toFixed(2);
      const credit = b.account_type === "live" ? { balance: newBal } : { demo_balance: newBal };
      await supabaseAdmin.from("profiles").update(credit).eq("id", b.user_id);
      await supabaseAdmin.from("aviator_bets").update({
        status: "cashed_out", cashed_out_at: mult, payout, settled_at: new Date().toISOString(),
      }).eq("id", b.id);
      await supabaseAdmin.from("transactions").insert({
        user_id: b.user_id, account_type: b.account_type, type: "trade_payout",
        amount: payout, balance_after: newBal, ref_id: b.id, note: `Aviator auto @ ${mult}x`,
      });
    } else {
      await supabaseAdmin.from("aviator_bets").update({
        status: "lost", payout: 0, settled_at: new Date().toISOString(),
      }).eq("id", b.id);
    }
  }
}

export const getAviatorHistory = createServerFn({ method: "GET" })
  .handler(async () => {
    const { data } = await supabaseAdmin
      .from("aviator_rounds")
      .select("round_number, crash_multiplier, server_seed, server_seed_hash, client_seed, nonce, crashed_at")
      .eq("status", "crashed")
      .order("round_number", { ascending: false })
      .limit(40);
    return { rounds: data ?? [] };
  });

export const getMyAviatorBets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("aviator_bets")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(20);
    return { bets: data ?? [] };
  });
