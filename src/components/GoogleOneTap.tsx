import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

// Google One Tap auto-prompt. Loads GSI script, prompts on every public page
// for non-authenticated visitors, exchanges the Google ID token for a Supabase
// session via signInWithIdToken (managed Lovable Cloud Google provider).
//
// Reads VITE_GOOGLE_CLIENT_ID if provided; otherwise One Tap is silently disabled.

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: Record<string, unknown>) => void;
          prompt: (cb?: (n: unknown) => void) => void;
          cancel: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

const STORAGE_DISMISSED = "tagopt:onetap-dismissed";

export function GoogleOneTap() {
  const { user, loading } = useAuth();
  const initializedRef = useRef(false);

  useEffect(() => {
    if (loading) return;
    if (user) return; // already signed in
    const dismissedAt = Number(localStorage.getItem(STORAGE_DISMISSED) ?? "0");
    if (Date.now() - dismissedAt < 1000 * 60 * 60 * 24) return; // re-prompt at most once a day per dismiss

    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
    if (!clientId) return; // silently no-op if not configured

    // Inject GSI script once
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    const init = () => {
      if (initializedRef.current) return;
      initializedRef.current = true;
      try {
        window.google?.accounts?.id?.initialize({
          client_id: clientId,
          auto_select: true,
          cancel_on_tap_outside: false,
          itp_support: true,
          callback: async (resp: { credential?: string }) => {
            if (!resp?.credential) return;
            const { error } = await supabase.auth.signInWithIdToken({
              provider: "google",
              token: resp.credential,
            });
            if (error) {
              console.error("One Tap sign-in failed", error);
              toast.error("Google sign-in failed");
              return;
            }
            toast.success("Welcome!");
          },
        });
        window.google?.accounts?.id?.prompt(() => {
          // notification handler (skipped/dismissed) — no-op
        });
      } catch (e) {
        console.warn("One Tap init failed", e);
      }
    };
    if (existing) {
      init();
    } else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.defer = true;
      s.onload = init;
      document.body.appendChild(s);
    }
    return () => {
      try { window.google?.accounts?.id?.cancel(); } catch { /* ignore */ }
    };
  }, [user, loading]);

  return null;
}
