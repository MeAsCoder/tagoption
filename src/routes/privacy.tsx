import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy — TagOptions" }] }),
  component: () => (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-3xl px-4 md:px-6 prose prose-invert">
          <h1 className="font-display text-4xl font-bold">Privacy Policy</h1>
          <p className="mt-6 text-muted-foreground">We collect only what's needed to operate your account: email, phone number, and trading activity. Payment data is processed by our payment partners and never stored on our servers. We do not sell your data.</p>
        </div>
      </section>
      <SiteFooter />
    </div>
  ),
});
