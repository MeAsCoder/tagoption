import { Outlet, Link, createRootRouteWithContext, HeadContent, Scripts, useRouter, useLocation } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/lib/auth-context";
import { CurrencyProvider } from "@/lib/currency-context";
import { GoogleOneTap } from "@/components/GoogleOneTap";
import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Network } from "@capacitor/network";
import { WifiOff, RefreshCcw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">The page you're looking for doesn't exist.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TagOptions — Trade Binary Options on Crypto, Forex & Stocks" },
      { name: "description", content: "Trade short-term options on Bitcoin, Ethereum, Forex and Stocks with payouts up to 87%. Trade 100+ assets worldwide." },
      { name: "author", content: "TagOptions" },
      { property: "og:title", content: "TagOptions — Trade Binary Options on Crypto, Forex & Stocks" },
      { property: "og:description", content: "Trade short-term options on Bitcoin, Ethereum, Forex and Stocks with payouts up to 87%. Trade 100+ assets worldwide." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "TagOptions — Trade Binary Options on Crypto, Forex & Stocks" },
      { name: "twitter:description", content: "Trade short-term options on Bitcoin, Ethereum, Forex and Stocks with payouts up to 87%. Trade 100+ assets worldwide." },
      { property: "og:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/dd76b1b2-7026-4299-bae4-30d03c7aacd1" },
      { name: "twitter:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/dd76b1b2-7026-4299-bae4-30d03c7aacd1" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const location = useLocation();
  const [isOffline, setIsOffline] = useState(false);

  // --- Capacitor Hardware Back Button & Network Status ---
  useEffect(() => {
    // Only register listeners if running in Capacitor
    if (typeof window !== "undefined" && (window as any).Capacitor) {
      // 1. Hardware Back Button Handling
      const backListener = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
        const isRoot = location.pathname === "/" || location.pathname === "/app" || location.pathname === "/app/trade";
        if (isRoot) {
          CapacitorApp.exitApp();
        } else {
          router.history.back();
        }
      });

      // 2. Network Status Handling
      Network.getStatus().then(status => {
        setIsOffline(!status.connected);
      });

      const networkListener = Network.addListener("networkStatusChange", status => {
        setIsOffline(!status.connected);
      });

      return () => {
        backListener.remove();
        networkListener.remove();
      };
    }
  }, [location.pathname, router.history]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CurrencyProvider>
          <Outlet />
          
          {/* Offline Overlay */}
          {isOffline && (
            <div className="fixed inset-0 z-[9999] bg-[#0d0f18] flex flex-col items-center justify-center p-6 text-center">
              <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 ring-4 ring-red-500/20 animate-pulse">
                <WifiOff className="w-10 h-10 text-red-500" />
              </div>
              <h1 className="text-2xl font-display font-bold text-white mb-2">Connection Lost</h1>
              <p className="text-slate-400 text-sm max-w-xs mb-8">
                Your device is currently offline. Please check your internet connection to continue trading.
              </p>
              <div className="flex flex-col gap-3 w-full max-w-[240px]">
                <Button 
                  onClick={() => window.location.reload()}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold h-12 rounded-xl flex items-center gap-2"
                >
                  <RefreshCcw className="w-4 h-4" /> Try Again
                </Button>
                <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 uppercase tracking-widest font-bold">
                  <ShieldAlert className="w-3 h-3" /> Encrypted Shell
                </div>
              </div>
            </div>
          )}

          <GoogleOneTap />
          <Toaster richColors theme="dark" position="top-right" />
        </CurrencyProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
