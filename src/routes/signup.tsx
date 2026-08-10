import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { z } from "zod";

export const Route = createFileRoute("/signup")({
  head: () => ({ meta: [{ title: "Open an account — TagOptions" }] }),
  component: SignupPage,
});

const schema = z.object({
  display_name: z.string().trim().min(2, "Name too short").max(80),
  email: z.string().trim().email("Invalid email").max(255),
  phone: z.string().trim().regex(/^\+?[0-9]{9,15}$/, "Use international format e.g. 2547XXXXXXXX").max(20),
  password: z.string().min(8, "At least 8 characters").max(128),
});

function SignupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ display_name: "", email: "", phone: "", password: "" });
  const [loading, setLoading] = useState(false);

  // Capture ref code from URL once and stash for post-signup apply
  if (typeof window !== "undefined") {
    const u = new URL(window.location.href);
    const ref = u.searchParams.get("ref");
    if (ref && !localStorage.getItem("tagopt:pendingRef")) {
      localStorage.setItem("tagopt:pendingRef", ref.toUpperCase());
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    setLoading(true);
    const pendingRef = typeof window !== "undefined" ? localStorage.getItem("tagopt:pendingRef") : null;
    const { error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/app/trade`,
        data: { display_name: parsed.data.display_name, phone: parsed.data.phone, ref_code: pendingRef ?? undefined },
      },
    });
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Account created. Welcome to TagOptions!");
    navigate({ to: "/app/trade" });
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex bg-hero grid-bg items-center justify-center p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-transparent to-transparent" />
        <div className="relative max-w-md">
          <Link to="/" className="flex items-center gap-2 mb-12">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-primary shadow-glow">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-primary-foreground" fill="currentColor"><path d="M3 17l6-6 4 4 8-8v6h2V3h-8v2h6L13 12 9 8l-7 7z" /></svg>
            </div>
            <span className="font-display text-xl font-bold">TagOptions</span>
          </Link>
          <h2 className="font-display text-4xl font-bold mb-4 text-balance">Start trading in under a minute.</h2>
          <ul className="space-y-3 text-muted-foreground">
            <li className="flex gap-3"><span className="text-primary">✓</span> $10,000 free demo balance</li>
            <li className="flex gap-3"><span className="text-primary">✓</span> M-Pesa & crypto deposits</li>
            <li className="flex gap-3"><span className="text-primary">✓</span> Payouts up to 87%</li>
            <li className="flex gap-3"><span className="text-primary">✓</span> 30s, 60s and 5m expiries</li>
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold">Open an account</h1>
            <p className="text-sm text-muted-foreground mt-1">Free to join. No card required.</p>
          </div>
          <div className="space-y-3">
            <div>
              <Label htmlFor="name">Full name</Label>
              <Input id="name" value={form.display_name} onChange={set("display_name")} required />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
            </div>
            <div>
              <Label htmlFor="phone">Phone (M-Pesa number)</Label>
              <Input id="phone" placeholder="2547XXXXXXXX" value={form.phone} onChange={set("phone")} required />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} required />
            </div>
          </div>
          <Button type="submit" className="w-full bg-gradient-primary text-primary-foreground hover:opacity-90" disabled={loading}>
            {loading ? "Creating..." : "Create account"}
          </Button>
          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">or</span></div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={async () => {
              const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/app/trade` });
              if (r.error) { toast.error(r.error.message); return; }
              if (r.redirected) return;
              navigate({ to: "/app/trade" });
            }}
          >
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
            Continue with Google
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={async () => {
              const r = await lovable.auth.signInWithOAuth("apple", { redirect_uri: `${window.location.origin}/app/trade` });
              if (r.error) { toast.error(r.error.message); return; }
              if (r.redirected) return;
              navigate({ to: "/app/trade" });
            }}
          >
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
            Continue with Apple
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full bg-gradient-to-r from-red-500/90 to-orange-500/90 text-white hover:opacity-90"
            onClick={() => navigate({ to: "/demo" })}
          >
            ✨ Try Demo First — no account needed
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            By signing up you agree that trading involves risk and you may lose your funds.
          </p>
          <p className="text-sm text-muted-foreground text-center">
            Already have an account? <Link to="/login" className="text-primary hover:underline">Log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
