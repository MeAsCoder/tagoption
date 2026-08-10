import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const Route = createFileRoute("/faq")({
  head: () => ({ meta: [{ title: "FAQ — TagOptions" }, { name: "description", content: "Common questions about trading on TagOptions." }] }),
  component: FAQPage,
});

const FAQS = [
  { q: "What are binary options?", a: "Binary options are short-term contracts where you predict whether a market price will be higher or lower at a specific expiry time. If correct, you earn a fixed payout; if not, you lose your stake." },
  { q: "How fast are deposits?", a: "M-Pesa deposits credit instantly via STK push. Crypto deposits credit after 1–2 network confirmations, usually within 10 minutes." },
  { q: "What's the minimum stake?", a: "$1 per trade on most markets. Demo trading is unlimited." },
  { q: "How do withdrawals work?", a: "Submit a withdrawal request from your wallet. Approved requests are paid out within 24 hours to your selected method." },
  { q: "Is there a demo account?", a: "Yes — every new account gets $10,000 in demo funds to practice with. Demo profits and losses do not affect your real balance." },
  { q: "What payouts do you offer?", a: "Payouts range from 80% to 87% depending on the asset. Each market shows its current payout before you trade." },
];

function FAQPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-3xl px-4 md:px-6">
          <h1 className="font-display text-4xl md:text-5xl font-bold">Questions, answered.</h1>
          <Accordion type="single" collapsible className="mt-10">
            {FAQS.map((f) => (
              <AccordionItem key={f.q} value={f.q} className="border-border/60">
                <AccordionTrigger className="text-left font-display font-semibold">{f.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
