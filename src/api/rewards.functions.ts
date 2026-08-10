import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Daily bonus: free demo credits, escalating with streak (day 1 = $50, +$25 each day, cap $300)
export const claimDailyBonus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const today = new Date().toISOString().slice(0, 10);
    // Check if already claimed today
    const { data: existing } = await supabaseAdmin
      .from("daily_bonus_claims")
      .select("id")
      .eq("user_id", userId)
      .eq("claim_date", today)
      .maybeSingle();
    if (existing) throw new Error("Already claimed today");

    const { data: prof } = await supabaseAdmin.from("profiles").select("*").eq("id", userId).single();
    if (!prof) throw new Error("Profile not found");
    const lastClaim = prof.last_bonus_claim ? new Date(prof.last_bonus_claim) : null;
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const wasYesterday = lastClaim && lastClaim.toISOString().slice(0, 10) === yesterday.toISOString().slice(0, 10);
    const streak = wasYesterday ? Number(prof.bonus_streak ?? 0) + 1 : 1;
    const amount = Math.min(300, 25 + streak * 25);

    const newDemo = +(Number(prof.demo_balance ?? 0) + amount).toFixed(2);
    await supabaseAdmin.from("profiles").update({
      demo_balance: newDemo,
      bonus_streak: streak,
      last_bonus_claim: today,
      xp: Number(prof.xp ?? 0) + 5,
    }).eq("id", userId);
    await supabaseAdmin.from("daily_bonus_claims").insert({
      user_id: userId, amount, streak_day: streak, claim_date: today,
    });
    return { amount, streak, new_balance: newDemo };
  });

const applyRefSchema = z.object({ referral_code: z.string().min(4).max(20) });
export const applyReferralCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => applyRefSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { data: me } = await supabaseAdmin.from("profiles").select("referred_by, referral_code").eq("id", userId).single();
    if (!me) throw new Error("Profile missing");
    if (me.referred_by) throw new Error("Referral already applied");
    if ((me.referral_code ?? "").toUpperCase() === data.referral_code.toUpperCase()) {
      throw new Error("Cannot use your own code");
    }
    const { data: ref } = await supabaseAdmin.from("profiles").select("id").eq("referral_code", data.referral_code.toUpperCase()).maybeSingle();
    if (!ref) throw new Error("Invalid code");
    await supabaseAdmin.from("profiles").update({ referred_by: ref.id }).eq("id", userId);
    await supabaseAdmin.from("referrals").insert({ referrer_id: ref.id, referee_id: userId }).then(() => {}, () => {});
    return { ok: true };
  });

export const getRewardsState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: prof }, { data: claimed }, { data: refs }, { data: lb }] = await Promise.all([
      supabaseAdmin.from("profiles").select("xp,level,referral_code,referred_by,bonus_streak").eq("id", userId).single(),
      supabaseAdmin.from("daily_bonus_claims").select("id,amount,streak_day").eq("user_id", userId).eq("claim_date", today).maybeSingle(),
      supabaseAdmin.from("referrals").select("referee_id,total_commission").eq("referrer_id", userId),
      supabaseAdmin.from("leaderboard_weekly").select("user_id,pnl,plays,week").order("pnl", { ascending: false }).limit(20),
    ]);
    return {
      profile: prof,
      claimed_today: !!claimed,
      claimed_amount: claimed?.amount ?? null,
      referral_count: refs?.length ?? 0,
      total_commission: (refs ?? []).reduce((s, r) => s + Number(r.total_commission ?? 0), 0),
      leaderboard: lb ?? [],
    };
  });
