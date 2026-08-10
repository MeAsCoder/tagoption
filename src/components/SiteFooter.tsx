import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  return (
    <footer className="border-t border-border/60 bg-surface/40 mt-20">
      <div className="mx-auto max-w-7xl px-4 md:px-6 py-12 grid gap-10 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2 mb-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-primary">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-primary-foreground" fill="currentColor">
                <path d="M3 17l6-6 4 4 8-8v6h2V3h-8v2h6L13 12 9 8l-7 7z" />
              </svg>
            </div>
            <span className="font-display text-lg font-bold">TagOptions</span>
          </div>
          <p className="text-sm text-muted-foreground max-w-md">
            Short-term options trading on crypto, forex, stocks and commodities. Fast deposits, transparent payouts.
          </p>
        </div>
        <div>
          <h4 className="font-display font-semibold mb-3 text-sm">Platform</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li><Link to="/markets" className="hover:text-foreground">Markets</Link></li>
            <li><Link to="/how-it-works" className="hover:text-foreground">How it works</Link></li>
            <li><Link to="/app" className="hover:text-foreground">Dashboard</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display font-semibold mb-3 text-sm">Support</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li><Link to="/faq" className="hover:text-foreground">FAQ</Link></li>
            <li><Link to="/terms" className="hover:text-foreground">Terms</Link></li>
            <li><Link to="/privacy" className="hover:text-foreground">Privacy</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border/60">
        <div className="mx-auto max-w-7xl px-4 md:px-6 py-6 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} TagOptions. All rights reserved.</p>
          <p className="text-balance text-center md:text-right">
            Trading involves risk. Only trade with funds you can afford to lose.
          </p>
        </div>
      </div>
    </footer>
  );
}
