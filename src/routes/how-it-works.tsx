import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/how-it-works")({
  head: () => ({
    meta: [
      { title: "How it works — TagOptions" },
      { name: "description", content: "Learn how to trade binary options on TagOptions in 4 simple steps." },
    ],
  }),
  component: HowPage,
});

const STEPS = [
  { n: "01", title: "Pick a market", body: "Choose from crypto, forex, stocks or commodities. Each shows its current payout." },
  { n: "02", title: "Predict direction", body: "Will the price be higher (CALL) or lower (PUT) at expiry? Pick one." },
  { n: "03", title: "Set stake & expiry", body: "Choose your stake amount and an expiry between 30 seconds and 5 minutes." },
  { n: "04", title: "Get paid instantly", body: "If your prediction is correct, your payout is credited the moment the trade settles." },
];

function HowPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-5xl px-4 md:px-6">
          <h1 className="font-display text-4xl md:text-5xl font-bold text-balance">Trading made simple.</h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl">Four steps from sign-up to your first payout.</p>

          <div className="mt-14 grid md:grid-cols-2 gap-6">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-xl border border-border/60 bg-gradient-card p-6">
                <div className="font-mono text-primary text-sm mb-2">{s.n}</div>
                <h3 className="font-display text-xl font-semibold mb-2">{s.title}</h3>
                <p className="text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-16 rounded-2xl border border-border/60 bg-hero p-10 text-center grid-bg">
            <h2 className="font-display text-2xl md:text-3xl font-bold">Try it risk-free with $10,000 demo cash.</h2>
            <Button asChild size="lg" className="mt-6 bg-gradient-primary text-primary-foreground hover:opacity-90">
              <Link to="/signup">Open free account</Link>
            </Button>
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
