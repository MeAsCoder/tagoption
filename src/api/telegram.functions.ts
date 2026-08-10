import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Returns the linked Telegram (if any) for the current user.
export const getMyTelegramLink = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("telegram_links")
      .select("telegram_user_id, telegram_username, default_account_type, created_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    return { link: data ?? null };
  });

// Generate a link token starting from the website. The user opens t.me/<bot>?start=link_<token>
// The bot will then call our handler which will see consumed_by is already set → completes the link.
export const startTelegramLinkFromWeb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // 6-digit token, allocate
    let code = "";
    for (let i = 0; i < 5; i++) {
      code = String(Math.floor(100000 + Math.random() * 900000));
      const { error } = await supabaseAdmin.from("telegram_link_codes").insert({
        code,
        telegram_user_id: 0, // placeholder; updated by bot when user runs /start link_<code>
        telegram_chat_id: 0,
        consumed_by: context.userId,
      });
      if (!error) return { code };
    }
    throw new Error("Could not allocate code");
  });

// User received a code in the bot via /link, now confirms it on the website.
export const confirmTelegramLinkWithCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().regex(/^\d{6}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row } = await supabaseAdmin
      .from("telegram_link_codes").select("*").eq("code", data.code).maybeSingle();
    if (!row) throw new Error("Invalid code");
    if (new Date(row.expires_at).getTime() < Date.now()) throw new Error("Code expired");
    if (!row.telegram_user_id || row.telegram_user_id === 0) throw new Error("Code not initialised by bot — run /link in the bot first");
    await supabaseAdmin.from("telegram_links").upsert({
      user_id: context.userId,
      telegram_user_id: row.telegram_user_id,
      telegram_chat_id: row.telegram_chat_id,
      telegram_username: row.telegram_username,
    }, { onConflict: "user_id" });
    await supabaseAdmin.from("telegram_link_codes").delete().eq("code", data.code);
    return { ok: true };
  });

export const unlinkTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await supabaseAdmin.from("telegram_links").delete().eq("user_id", context.userId);
    return { ok: true };
  });
