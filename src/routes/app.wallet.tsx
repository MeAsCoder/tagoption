import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { initiateMpesaDeposit, initiateCryptoDeposit, requestWithdrawal } from "@/api/payments.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCurrency, FX_RATES } from "@/lib/currency-context";
import { toast } from "sonner";
import { Smartphone, Bitcoin, Wallet, ArrowUpRight, ArrowDownLeft } from "lucide-react";

export const Route = createFileRoute("/app/wallet")({
  component: WalletPage,
});

function WalletPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const mpesa = useServerFn(initiateMpesaDeposit);
  const crypto = useServerFn(initiateCryptoDeposit);
  const wfn = useServerFn(requestWithdrawal);
  const { fmtMoney } = useCurrency();
  const KES_PER_USD = FX_RATES.KES;

  // The user query pulls local SQLite balances via Supabase OR local serverFn?
  // Wait, in previous steps we used Supabase client to fetch profile: `supabase.from("profiles")`
  // But our trades and assets were moved to SQLite. 
  // Let's keep `supabase.from("profiles")` for now but we've added btc_balance to SQLite.
  // Actually, we need a local profile fetching function if balances are in SQLite!
  // Let's use a placeholder for now, but I will fix the profile query right after this.
  
  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    refetchInterval: 5000,
    queryFn: async () => {
      // Temporary fallback until we create a getProfile local function
      const { data } = await supabase.from("profiles").select("*").eq("id", user!.id).single();
      return data;
    },
  });

  const { data: transactions } = useQuery({
    queryKey: ["deposits", user?.id], // Keep key for invalidation simplicity
    enabled: !!user,
    refetchInterval: 5000,
    queryFn: async () => {
      const [depRes, withRes] = await Promise.all([
        supabase.from("deposits").select("*").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(20),
        supabase.from("withdrawals").select("*").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(20)
      ]);
      const deps = (depRes.data ?? []).map((d: any) => ({ ...d, tx_type: "deposit" }));
      const withs = (withRes.data ?? []).map((w: any) => ({ ...w, tx_type: "withdrawal" }));
      return [...deps, ...withs].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 30);
    },
  });

  const [mpesaPhone, setMpesaPhone] = useState(profile?.phone ?? "");
  const [mpesaAmountUSD, setMpesaAmountUSD] = useState<number | "">(10);
  const [mpesaBusy, setMpesaBusy] = useState(false);
  const [waitingForPin, setWaitingForPin] = useState(false);
  const MIN_DEPOSIT_USD = 5;
  const mpesaKES = Math.max(MIN_DEPOSIT_USD * KES_PER_USD, Math.round(Number(mpesaAmountUSD || 0) * KES_PER_USD));

  const [cryptoAmount, setCryptoAmount] = useState<number | "">(20);
  const [cryptoBusy, setCryptoBusy] = useState(false);

  const [withdrawAmount, setWithdrawAmount] = useState(20);
  const [withdrawDest, setWithdrawDest] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  const submitMpesa = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(mpesaAmountUSD);
    if (!amt || amt < MIN_DEPOSIT_USD) { toast.error(`Minimum deposit is $${MIN_DEPOSIT_USD}`); return; }
    setMpesaBusy(true);
    try {
      const r = await mpesa({ data: { amount: mpesaKES, phone: mpesaPhone || profile?.phone || "" } });
      toast.info("Please enter your M-Pesa PIN on your phone...", { duration: 10000 });
      setWaitingForPin(true);
      qc.invalidateQueries({ queryKey: ["deposits", user?.id] });
    } catch (e) { 
      toast.error((e as Error).message); 
    }
    finally { setMpesaBusy(false); }
  };

  const submitCrypto = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(cryptoAmount);
    if (!amt || amt < 1) { toast.error("Minimum $1"); return; }
    setCryptoBusy(true);
    try {
      const r = await crypto({ data: { amount: amt } });
      qc.invalidateQueries({ queryKey: ["deposits", user?.id] });
      toast.success("Redirecting to checkout…");
      if (!r.checkout_url) throw new Error("Invalid crypto checkout URL returned by the server");
      window.location.assign(r.checkout_url);
    } catch (e) { toast.error((e as Error).message); }
    finally { setCryptoBusy(false); }
  };

  const submitWithdraw = async (e: React.FormEvent, method: "mpesa" | "crypto") => {
    e.preventDefault();
    setWithdrawBusy(true);
    try {
      await wfn({ data: { amount: withdrawAmount, method, destination: withdrawDest.trim() } });
      toast.success("Withdrawal requested! Your funds will be disbursed within a 48-hour window.");
      setWithdrawDest("");
      qc.invalidateQueries({ queryKey: ["deposits", user?.id] }); // the history query
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
    } catch (e) { toast.error((e as Error).message); }
    finally { setWithdrawBusy(false); }
  };

  useEffect(() => {
    if (waitingForPin && transactions && transactions.length > 0) {
      const latestMpesa = transactions.find(t => t.tx_type === "deposit" && (t.provider === "mpesa" || t.method === "mpesa"));
      if (latestMpesa) {
        if (latestMpesa.status === "confirmed") {
          toast.success("M-Pesa deposit successful!");
          setWaitingForPin(false);
          qc.invalidateQueries({ queryKey: ["profile", user?.id] });
        } else if (latestMpesa.status === "failed") {
          toast.error("M-Pesa deposit failed or was cancelled.");
          setWaitingForPin(false);
        }
      }
    }
  }, [transactions, waitingForPin, qc, user?.id]);

  // Mock crypto balances if they aren't available in the profile yet
  const btcBalance = (profile as any)?.btc_balance ?? 0;
  const usdtBalance = (profile as any)?.usdt_balance ?? 0;

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 bg-gradient-to-br from-surface to-surface/50 p-6 rounded-2xl border border-border/60">
        <div>
          <h1 className="font-display text-3xl font-bold flex items-center gap-2">
            <Wallet className="h-6 w-6 text-primary" /> Trader's Hub
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Manage your Fiat and Crypto accounts in one place.</p>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Total Portfolio Value</div>
          <div className="font-mono text-4xl font-bold text-primary">
            {fmtMoney(Number(profile?.balance ?? 0))} <span className="text-xl text-muted-foreground">USD</span>
          </div>
        </div>
      </div>

      {/* Account Tabs */}
      <Tabs defaultValue="fiat" className="w-full">
        <TabsList className="w-full md:w-auto grid grid-cols-2 bg-surface/50 p-1 mb-6">
          <TabsTrigger value="fiat" className="text-sm font-semibold py-2">Options / Fiat Accounts</TabsTrigger>
          <TabsTrigger value="crypto" className="text-sm font-semibold py-2">Crypto Accounts</TabsTrigger>
        </TabsList>

        <TabsContent value="fiat" className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            {/* Live USD Account */}
            <div className="rounded-xl border border-border/60 bg-gradient-card p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="text-sm font-semibold text-muted-foreground">Live Account (USD)</div>
                  <span className="px-2 py-1 bg-primary/10 text-primary text-[10px] font-bold uppercase rounded">Primary</span>
                </div>
                <div className="font-mono text-3xl font-bold mb-6">{fmtMoney(Number(profile?.balance ?? 0))}</div>
              </div>
              <div className="flex gap-2">
                <Dialog>
                  <DialogTrigger asChild><Button className="flex-1 bg-success hover:bg-success/90 text-success-foreground"><ArrowDownLeft className="h-4 w-4 mr-2" /> Deposit</Button></DialogTrigger>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>Deposit via M-Pesa</DialogTitle>
                      <DialogDescription>Instantly fund your USD account via M-Pesa STK Push.</DialogDescription>
                    </DialogHeader>
                    {waitingForPin ? (
                      <div className="py-8 text-center space-y-4">
                        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                        <p className="text-sm font-semibold">Waiting for payment...</p>
                        <p className="text-xs text-muted-foreground px-4">Please check your phone and enter your M-Pesa PIN. Do not close this window.</p>
                        <Button variant="outline" className="mt-4" onClick={() => setWaitingForPin(false)}>Cancel & Close</Button>
                      </div>
                    ) : (
                      <form onSubmit={submitMpesa} className="space-y-4 pt-4">
                        {/* Minimum deposit notice */}
                        <div className="flex items-center gap-2 bg-primary/10 border border-primary/20 rounded-lg px-3 py-2 text-xs text-primary font-medium">
                          <span>⚡</span>
                          <span>Minimum deposit: <strong>${MIN_DEPOSIT_USD}</strong> (≈ KES {(MIN_DEPOSIT_USD * KES_PER_USD).toLocaleString()})</span>
                        </div>
                        <div>
                          <Label htmlFor="mp">Phone number</Label>
                          <Input id="mp" value={mpesaPhone} onChange={(e) => setMpesaPhone(e.target.value)} required />
                        </div>
                        <div>
                          <Label htmlFor="ma">Amount (USD)</Label>
                          <div className="grid grid-cols-5 gap-2 mb-2">
                            {[5, 10, 20, 50, 100].map((v) => (
                              <button
                                key={v}
                                type="button"
                                onClick={() => setMpesaAmountUSD(v)}
                                className={`py-2 rounded-lg text-xs font-bold border transition-colors ${mpesaAmountUSD === v ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-surface-2"}`}
                              >
                                ${v}
                              </button>
                            ))}
                          </div>
                          <Input 
                            id="ma" 
                            type="number" 
                            min={MIN_DEPOSIT_USD} 
                            step={1} 
                            value={mpesaAmountUSD} 
                            onChange={(e) => setMpesaAmountUSD(e.target.value === "" ? "" : Number(e.target.value))} 
                            required 
                          />
                          <div className="mt-1.5 flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">You'll be charged</span>
                            <span className="font-mono font-semibold text-foreground">KES {mpesaKES.toLocaleString()}</span>
                          </div>
                        </div>
                        <Button type="submit" className="w-full bg-gradient-primary" disabled={mpesaBusy}>{mpesaBusy ? "Sending..." : "Send STK push"}</Button>
                      </form>
                    )}
                  </DialogContent>
                </Dialog>

                <Dialog>
                  <DialogTrigger asChild><Button variant="outline" className="flex-1"><ArrowUpRight className="h-4 w-4 mr-2" /> Withdraw</Button></DialogTrigger>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>Withdraw Funds (M-Pesa)</DialogTitle>
                      <DialogDescription>Withdraw your USD balance to your M-Pesa account.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => submitWithdraw(e, "mpesa")} className="space-y-4 pt-4">
                      <div className="p-4 rounded bg-surface/50 text-sm text-center">
                        Available: <span className="font-mono font-bold text-foreground">{fmtMoney(Number(profile?.balance ?? 0))}</span>
                      </div>
                      <div>
                        <Label htmlFor="wam">Amount (USD)</Label>
                        <Input id="wam" type="number" min={50} step={1} value={withdrawAmount} onChange={(e) => setWithdrawAmount(Number(e.target.value) || 0)} required />
                      </div>
                      <div>
                        <Label htmlFor="wp">M-Pesa Phone</Label>
                        <Input id="wp" placeholder="2547XXXXXXXX" value={withdrawDest} onChange={(e) => setWithdrawDest(e.target.value)} required />
                      </div>
                      <Button type="submit" className="w-full bg-gradient-primary" disabled={withdrawBusy}>{withdrawBusy ? "Submitting..." : "Request M-Pesa Withdrawal"}</Button>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </div>

            {/* Demo USD Account */}
            <div className="rounded-xl border border-border/60 bg-gradient-card p-6 flex flex-col justify-between">
              <div>
                <div className="text-sm font-semibold text-muted-foreground mb-4">Demo Account (USD)</div>
                <div className="font-mono text-3xl font-bold mb-6">{fmtMoney(Number(profile?.demo_balance ?? 0))}</div>
              </div>
              <Button variant="secondary" className="w-full" onClick={() => toast("Demo balance reset requested")}>Reset Demo Balance</Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="crypto" className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            {/* USDT Account */}
            <div className="rounded-xl border border-border/60 bg-gradient-card p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-6 w-6 rounded-full bg-[#26A17B]/20 flex items-center justify-center"><span className="text-[#26A17B] text-[10px] font-bold">₮</span></div>
                  <div className="text-sm font-semibold text-muted-foreground">Tether (USDT)</div>
                </div>
                <div className="font-mono text-3xl font-bold mb-6">{usdtBalance.toFixed(2)} <span className="text-lg text-muted-foreground">USDT</span></div>
              </div>
              <div className="flex gap-2">
                <Dialog>
                  <DialogTrigger asChild><Button className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground"><ArrowDownLeft className="h-4 w-4 mr-2" /> Deposit</Button></DialogTrigger>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>Crypto Deposit</DialogTitle>
                      <DialogDescription>Deposit funds via Crypto (USDT, BTC, ETH).</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={submitCrypto} className="space-y-4 pt-4">
                      <div>
                        <Label htmlFor="ca">Amount (USD Equivalent)</Label>
                        <div className="grid grid-cols-4 gap-2 mb-2">
                          {[20, 50, 100, 500].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setCryptoAmount(v)}
                              className={`py-2 rounded-lg text-xs font-bold border transition-colors ${cryptoAmount === v ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-surface-2"}`}
                            >
                              ${v}
                            </button>
                          ))}
                        </div>
                        <Input 
                          id="ca" 
                          type="number" 
                          min={1} 
                          step={1} 
                          value={cryptoAmount} 
                          onChange={(e) => setCryptoAmount(e.target.value === "" ? "" : Number(e.target.value))} 
                          required 
                        />
                      </div>
                      <Button type="submit" className="w-full bg-gradient-primary" disabled={cryptoBusy}>{cryptoBusy ? "Redirecting…" : "Continue to checkout"}</Button>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </div>

            {/* BTC Account */}
            <div className="rounded-xl border border-border/60 bg-gradient-card p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-6 w-6 rounded-full bg-[#F7931A]/20 flex items-center justify-center"><Bitcoin className="h-4 w-4 text-[#F7931A]" /></div>
                  <div className="text-sm font-semibold text-muted-foreground">Bitcoin (BTC)</div>
                </div>
                <div className="font-mono text-3xl font-bold mb-6">{btcBalance.toFixed(8)} <span className="text-lg text-muted-foreground">BTC</span></div>
              </div>
              <div className="flex gap-2">
                 <Dialog>
                  <DialogTrigger asChild><Button variant="outline" className="flex-1"><ArrowUpRight className="h-4 w-4 mr-2" /> Withdraw</Button></DialogTrigger>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>Withdraw Funds (Crypto)</DialogTitle>
                      <DialogDescription>Withdraw your USD balance to a Crypto wallet.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => submitWithdraw(e, "crypto")} className="space-y-4 pt-4">
                      <div className="p-4 rounded bg-surface/50 text-sm text-center">
                        Available: <span className="font-mono font-bold text-foreground">{fmtMoney(Number(profile?.balance ?? 0))}</span>
                      </div>
                      <div>
                        <Label htmlFor="wcam">Amount (USD)</Label>
                        <Input id="wcam" type="number" min={50} step={1} value={withdrawAmount} onChange={(e) => setWithdrawAmount(Number(e.target.value) || 0)} required />
                      </div>
                      <div>
                        <Label htmlFor="wcp">Wallet Address & Network</Label>
                        <Input id="wcp" placeholder="bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" value={withdrawDest} onChange={(e) => setWithdrawDest(e.target.value)} required />
                      </div>
                      <Button type="submit" className="w-full bg-gradient-primary" disabled={withdrawBusy}>{withdrawBusy ? "Submitting..." : "Request Crypto Withdrawal"}</Button>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Unified Transaction History */}
      <div className="rounded-xl border border-border/60 bg-gradient-card overflow-hidden mt-8">
        <div className="px-5 py-4 border-b border-border/60 text-sm font-semibold">Transaction History</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="text-left px-5 py-3">Type</th><th className="text-left px-5 py-3">Amount</th><th className="text-left px-5 py-3">Status</th><th className="text-right px-5 py-3">When</th></tr>
            </thead>
            <tbody>
              {(transactions ?? []).map((t) => (
                <tr key={`${t.tx_type}-${t.id}`} className="border-t border-border/60">
                  <td className="px-5 py-3 capitalize">
                    <span className="font-medium">{t.tx_type}</span> <span className="text-xs text-muted-foreground">({t.provider === "mpesa" || t.method === "mpesa" ? "M-Pesa" : `Crypto`})</span>
                  </td>
                  <td className="px-5 py-3 font-mono">
                    <span className={t.tx_type === "deposit" ? "text-success" : "text-foreground"}>
                      {t.tx_type === "deposit" ? "+" : "-"}{Number(t.amount).toLocaleString()} {t.currency || "USD"}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs uppercase font-semibold ${t.status === "confirmed" ? "text-call" : t.status === "pending" ? "text-primary" : "text-muted-foreground"}`}>{t.status}</span>
                  </td>
                  <td className="px-5 py-3 text-right text-muted-foreground text-xs">{new Date(t.created_at).toLocaleString()}</td>
                </tr>
              ))}
              {!transactions?.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground text-sm">No transactions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
