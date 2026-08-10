import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms — TagOptions" }] }),
  component: () => (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-3xl px-4 md:px-6 prose prose-invert">
          <h1 className="font-display text-4xl font-bold">Terms of Service</h1>
          <p className="mt-6 text-muted-foreground">By using TagOptions you acknowledge that trading binary options carries significant risk and you may lose your entire stake. Trades are settled at the on-platform market price at expiry. Deposits and withdrawals are subject to verification. TagOptions reserves the right to suspend any account suspected of abuse or fraud.</p>
          <p className="mt-4 text-muted-foreground">This is a demonstration platform. Do not trade with funds you cannot afford to lose.</p>
        </div>
      </section>
      <SiteFooter />
    </div>
  ),
});
