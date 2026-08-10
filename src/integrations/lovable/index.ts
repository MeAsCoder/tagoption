// Supabase-native OAuth — replaces the Lovable Cloud Auth proxy.
// Works on any deployment (Vercel, self-hosted, etc.)
import { supabase } from "../supabase/client";

type SignInOptions = {
  redirect_uri?: string;
};

export const lovable = {
  auth: {
    signInWithOAuth: async (provider: "google" | "apple" | "microsoft", opts?: SignInOptions) => {
      const providerMap: Record<string, "google" | "apple"> = {
        google: "google",
        apple: "apple",
        microsoft: "azure", // Supabase uses "azure" for Microsoft
      };
      const { error } = await supabase.auth.signInWithOAuth({
        provider: providerMap[provider] as "google" | "apple" | "azure",
        options: {
          redirectTo: opts?.redirect_uri ?? `${window.location.origin}/app/trade`,
        },
      });
      if (error) return { error, redirected: false };
      // OAuth opens a redirect — signal the caller so it doesn't navigate too
      return { redirected: true, error: null };
    },
  },
};
