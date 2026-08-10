import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { requestWithdrawal } from "@/api/payments.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtUSD } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/app/withdraw")({
  component: WithdrawPage,
});

function WithdrawPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const wfn = useServerFn(requestWithdrawal);

  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("profiles").select("*").eq("id", user!.id).single()).data,
  });
  const { data: list } = useQuery({
    queryKey: ["withdrawals", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("withdrawals").select("*").eq("user_id", user!.id).order("created_at", { ascending: false })).data ?? [],
  });

  const [amount, setAmount] = useState<number | "">(20);
  const [method, setMethod] = useState<"mpesa" | "crypto">("mpesa");
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt < 10) { toast.error("Minimum $10"); return; }
    setBusy(true);
    try {
      await wfn({ data: { amount: amt, method, destination: destination.trim() } });
      toast.success("Withdrawal requested! Your funds will be disbursed within a 48-hour window.");
      setDestination("");
      qc.invalidateQueries({ queryKey: ["withdrawals", user?.id] });
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Withdraw</h1>
        <p className="text-sm text-muted-foreground mt-1">Available: <span className="font-mono font-semibold text-foreground">{fmtUSD(Number(profile?.balance ?? 0))}</span></p>
      </div>

      <form onSubmit={submit} className="rounded-xl border border-border/60 bg-gradient-card p-5 space-y-4">
        <div>
          <Label>Method</Label>
          <div className="grid grid-cols-2 gap-2 mt-1">
            {(["mpesa", "crypto"] as const).map((m) => (
              <button type="button" key={m} onClick={() => setMethod(m)}
                className={`rounded-md py-2 text-sm font-semibold border ${method === m ? "bg-primary text-primary-foreground border-primary" : "border-border bg-surface-2"}`}>
                {m === "mpesa" ? "M-Pesa" : "Crypto"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="amt">Amount (USD)</Label>
          <div className="grid grid-cols-4 gap-2 mt-1 mb-2">
            {[10, 20, 50, 100].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(v)}
                className={`py-2 rounded-lg text-xs font-bold border transition-colors ${amount === v ? "bg-primary text-primary-foreground border-primary" : "border-border bg-surface-2 hover:bg-surface-2/80"}`}
              >
                ${v}
              </button>
            ))}
          </div>
          <Input 
            id="amt" 
            type="number" 
            min={50} 
            step={1} 
            value={amount} 
            onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))} 
            required 
          />
        </div>
        <div>
          <Label htmlFor="dest">{method === "mpesa" ? "M-Pesa phone" : "Wallet address"}</Label>
          <Input id="dest" value={destination} onChange={(e) => setDestination(e.target.value)} required />
        </div>
        <Button type="submit" className="w-full bg-gradient-primary text-primary-foreground" disabled={busy}>
          {busy ? "Submitting..." : "Request withdrawal"}
        </Button>
      </form>

      <div className="rounded-xl border border-border/60 bg-gradient-card overflow-hidden">
        <div className="px-5 py-4 border-b border-border/60 text-sm font-semibold">Withdrawal history</div>
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="text-left px-5 py-3">Amount</th><th className="text-left px-5 py-3">Method</th><th className="text-left px-5 py-3">Status</th><th className="text-right px-5 py-3">When</th></tr>
          </thead>
          <tbody>
            {(list ?? []).map((w) => (
              <tr key={w.id} className="border-t border-border/60">
                <td className="px-5 py-3 font-mono">{fmtUSD(Number(w.amount))}</td>
                <td className="px-5 py-3 capitalize">{w.method}</td>
                <td className="px-5 py-3 text-xs uppercase font-semibold">{w.status}</td>
                <td className="px-5 py-3 text-right text-muted-foreground text-xs">{new Date(w.created_at).toLocaleString()}</td>
              </tr>
            ))}
            {!list?.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground text-sm">No withdrawals yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
