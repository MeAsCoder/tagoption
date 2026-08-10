import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/markets")({
  head: () => ({
    meta: [
      { title: "Markets — TagOptions" },
      { name: "description", content: "Trade crypto, forex, stocks and commodities with payouts up to 87%." },
    ],
  }),
  component: MarketsPage,
});

function MarketsPage() {
  const { data: assets } = useQuery({
    queryKey: ["assets"],
    queryFn: async () => {
      const { data, error } = await supabase.from("assets").select("*").eq("active", true).order("category");
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <h1 className="font-display text-4xl md:text-5xl font-bold">Markets</h1>
          <p className="mt-3 text-muted-foreground max-w-2xl">All instruments available on TagOptions. Click any to start trading.</p>

          <div className="mt-10 rounded-xl border border-border/60 bg-gradient-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/50 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-5 py-3">Symbol</th>
                  <th className="text-left px-5 py-3">Name</th>
                  <th className="text-left px-5 py-3 hidden sm:table-cell">Category</th>
                  <th className="text-right px-5 py-3">Payout</th>
                  <th className="text-right px-5 py-3 hidden sm:table-cell">Min stake</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {assets?.map((a) => (
                  <tr key={a.id} className="border-t border-border/60 hover:bg-surface-2/30">
                    <td className="px-5 py-3 font-mono font-semibold">{a.symbol}</td>
                    <td className="px-5 py-3">{a.name}</td>
                    <td className="px-5 py-3 hidden sm:table-cell capitalize text-muted-foreground">{a.category}</td>
                    <td className="px-5 py-3 text-right text-primary font-semibold">{a.payout_pct}%</td>
                    <td className="px-5 py-3 text-right hidden sm:table-cell text-muted-foreground">${a.min_stake}</td>
                    <td className="px-5 py-3 text-right">
                      <Link to="/app/trade" className="text-primary hover:underline">Trade →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
