import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { 
  LayoutDashboard, LineChart, Wallet, ArrowDownToLine, History, 
  LogOut, Sparkles, Zap, Plane, Gift, Send, Menu, X, Sun, Moon, Volume2, User, Bell, Lock, ShieldCheck, UserCheck
} from "lucide-react";
import { ModeProvider, useMode } from "@/lib/mode-context";
import { useCurrency, FX_RATES, type DisplayCurrency } from "@/lib/currency-context";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";

const NAV = [
  { to: "/app", label: "Overview", icon: LayoutDashboard },
  { to: "/app/trade", label: "Trade", icon: LineChart },
  { to: "/app/aviator", label: "Aviator", icon: Plane },
  { to: "/app/rewards", label: "Rewards", icon: Gift },
  { to: "/app/wallet", label: "Wallet", icon: Wallet },
  { to: "/app/withdraw", label: "Withdraw", icon: ArrowDownToLine },
  { to: "/app/history", label: "History", icon: History },
  { to: "/app/telegram", label: "Telegram", icon: Send },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ModeProvider>
      <AppShellInner>{children}</AppShellInner>
    </ModeProvider>
  );
}

function AppShellInner({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, setMode, demoWins, resetDemoWins } = useMode();
  const { currency, setCurrency, fmtMoney } = useCurrency();
  const [promptOpen, setPromptOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [showBanner, setShowBanner] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [loading, user, navigate]);

  // Auto-close sidebar on route change
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname]);

  // Prevent body scroll when sidebar is open
  useEffect(() => {
    if (isSidebarOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isSidebarOpen]);

  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user!.id).single();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (mode !== "demo") return;
    if (demoWins >= 2 && Number(profile?.balance ?? 0) < 10) {
      setPromptOpen(true);
    }
  }, [demoWins, mode, profile?.balance]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const isDemo = mode === "demo";
  const tintClass = isDemo
    ? "bg-[oklch(0.18_0.08_25)] text-foreground"
    : "bg-[oklch(0.16_0.08_255)] text-foreground";
  const accentRing = isDemo ? "ring-red-500/40" : "ring-blue-500/40";
  const headerBar = isDemo
    ? "bg-gradient-to-r from-red-950/70 via-red-900/40 to-background/60"
    : "bg-gradient-to-r from-blue-950/70 via-blue-900/40 to-background/60";

  const balance = isDemo ? Number(profile?.demo_balance ?? 0) : Number(profile?.balance ?? 0);
  const isTradeRoute = location.pathname === "/app/trade";

  return (
    <div className={`h-[100dvh] flex flex-col md:flex-row overflow-hidden ${tintClass}`}>
      {/* Mobile Drawer (Sidebar) Overlay */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm md:hidden" 
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Mobile Drawer Container */}
      <div 
        className={`fixed inset-y-0 left-0 z-[60] w-72 bg-trade-panel border-r border-trade-border transform transition-transform duration-300 ease-in-out md:hidden ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between p-4 border-b border-white/5">
            <Link to="/" className="flex items-center gap-2">
              <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${isDemo ? "bg-gradient-to-br from-red-500 to-orange-500" : "bg-gradient-to-br from-blue-500 to-cyan-500"}`}>
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor">
                  <path d="M3 17l6-6 4 4 8-8v6h2V3h-8v2h6L13 12 9 8l-7 7z" />
                </svg>
              </div>
              <span className="font-display font-bold">TagOptions</span>
            </Link>
            <button onClick={() => setIsSidebarOpen(false)} className="p-2 text-muted-foreground hover:text-white">
              <X className="h-6 w-6" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
            {/* Mode Switcher inside Drawer */}
            <div className="space-y-3">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">Account Mode</div>
              <div className="flex rounded-lg bg-surface-2 p-1 ring-1 ring-border/60">
                <button
                  onClick={() => setMode("demo")}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold uppercase transition-all ${isDemo ? "bg-red-500 text-white shadow-lg" : "text-muted-foreground"}`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Demo
                </button>
                <button
                  onClick={() => setMode("live")}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold uppercase transition-all ${!isDemo ? "bg-blue-500 text-white shadow-lg" : "text-muted-foreground"}`}
                >
                  <Zap className="h-3.5 w-3.5" /> Live
                </button>
              </div>
            </div>

            <nav className="space-y-1">
              {NAV.map((n) => {
                const active = location.pathname === n.to || (n.to !== "/app" && location.pathname.startsWith(n.to));
                const Icon = n.icon;
                return (
                  <Link
                    key={n.to}
                    to={n.to}
                    className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition-all active:scale-95 ${
                      active
                        ? isDemo ? "bg-red-500/10 text-red-400 font-bold" : "bg-blue-500/10 text-blue-400 font-bold"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {n.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="p-4 border-t border-white/5">
            <Button 
              variant="ghost" 
              className="w-full justify-start gap-3 text-red-400 hover:bg-red-400/10 hover:text-red-300 h-12 rounded-xl"
              onClick={async () => { await signOut(); navigate({ to: "/" }); }}
            >
              <LogOut className="h-5 w-5" /> Sign out
            </Button>
          </div>
        </div>
      </div>


      <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-trade-bg text-trade-text overflow-hidden">
        {/* App Download Banner (Mobile Only) */}
        {showBanner && (
          <div className="md:hidden bg-blue-600 px-3 py-2 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                <ArrowDownToLine className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-white text-sm font-bold leading-none">Get the TagOption App</div>
                <div className="text-white/80 text-[10px] mt-1">Get a better trading experience</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => toast("🚀 Coming Soon!", { description: "The TagOption mobile app is currently in development. Stay tuned!" })} className="bg-white text-blue-600 hover:bg-white/90 text-xs font-bold h-7 rounded-full px-4">Download</Button>
              <button onClick={() => setShowBanner(false)} className="p-1 text-white/70 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
          </div>
        )}

        {/* Main Header - Top Navigation like tagoption.ke */}
        <header className={`h-[52px] border-b border-trade-border flex items-center justify-between px-2 md:px-5 backdrop-blur-md sticky top-0 z-40 bg-trade-panel text-trade-text shrink-0`}>
          <div className="flex items-center gap-3 md:gap-6 h-full">
            {/* Mobile Hamburger Trigger */}
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden p-1.5 -ml-1 text-trade-muted hover:text-trade-text"
            >
              <Menu className="h-6 w-6" />
            </button>

            {/* Logo area */}
            <Link to="/app/trade" className="flex items-center hover:opacity-90 transition-opacity">
              <div className="bg-red-500 rounded-lg text-white font-bold w-7 h-7 flex items-center justify-center text-sm shadow-md">
                T
              </div>
            </Link>
            
            {/* Desktop Top Navigation */}
            <div className="hidden md:flex items-center h-full gap-6 text-[13px]">
              <Link to="/app/trade" className={`flex items-center gap-1.5 h-full hover:text-white transition-colors ${location.pathname === "/app/trade" ? "text-white border-b-2 border-blue-500" : ""}`}><LayoutDashboard className="w-4 h-4" /> Trader's Hub</Link>
              <Link to="/app/wallet" className={`flex items-center gap-1.5 h-full hover:text-white transition-colors ${location.pathname === "/app/wallet" ? "text-white border-b-2 border-blue-500" : ""}`}><ArrowDownToLine className="w-4 h-4" /> Deposit</Link>
              <Link to="/app/withdraw" className={`flex items-center gap-1.5 h-full hover:text-white transition-colors ${location.pathname === "/app/withdraw" ? "text-white border-b-2 border-blue-500" : ""}`}><Wallet className="w-4 h-4" /> Withdraw</Link>
              <Link to="/app/history" className={`flex items-center gap-1.5 h-full hover:text-white transition-colors ${location.pathname === "/app/history" ? "text-white border-b-2 border-blue-500" : ""}`}><History className="w-4 h-4" /> History</Link>
              <button className="flex items-center gap-1.5 hover:text-white transition-colors"><Send className="w-4 h-4" /> Chat</button>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-3 flex-1 justify-end">
            {/* AI Button - Desktop */}
            <button className="hidden sm:flex items-center gap-1.5 bg-indigo-600/20 text-indigo-400 hover:text-indigo-300 px-3 py-1.5 rounded-full text-xs font-bold transition-colors">
              <Sparkles className="w-3.5 h-3.5" /> AI
            </button>

            {/* Account Toggle & Balance (Mobile/Desktop combined) */}
            <div className="flex items-center bg-[#0e1015] rounded-full p-1 border border-white/5 mr-auto md:mr-0 ml-2 md:ml-0 shadow-inner min-w-0">
              <button onClick={() => setMode(isDemo ? "live" : "demo")} className={`shrink-0 w-5 h-5 md:w-6 md:h-6 rounded-md flex items-center justify-center text-[10px] md:text-xs font-bold text-white transition-colors ${isDemo ? "bg-red-500" : "bg-[#3b82f6]"}`}>
                {isDemo ? "D" : "R"}
              </button>
              <div className="px-1.5 md:px-2 font-mono text-[11px] md:text-sm font-bold text-[#3b82f6] truncate min-w-0 max-w-[80px] md:max-w-none">
                {String(fmtMoney(balance)).includes('$') ? fmtMoney(balance) : `$${fmtMoney(balance)}`}
              </div>
              <ChevronDown className="shrink-0 w-3 h-3 text-trade-muted mr-1" />
            </div>

            <button className="text-trade-muted hover:text-trade-text p-1 transition-colors hidden lg:block">
              <Volume2 className="h-4 w-4 md:h-5 md:w-5" />
            </button>
            
            <button 
              onClick={() => {
                const nextDark = !isDark;
                setIsDark(nextDark);
                if (nextDark) document.documentElement.classList.remove("light");
                else document.documentElement.classList.add("light");
              }}
              className="text-trade-muted hover:text-trade-text p-1 hidden md:block transition-colors"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button className="text-trade-muted hover:text-trade-text p-1 transition-colors lg:hidden">
              <Volume2 className="h-4 w-4" />
            </button>

            <Button
              size="sm"
              onClick={() => navigate({ to: "/app/wallet" })}
              className={`text-[11px] md:text-xs font-bold text-white px-3 md:px-5 h-7 md:h-8 rounded-lg shadow-md transition-opacity hover:opacity-90 ${isDemo ? "bg-red-500" : "bg-[#3b82f6]"}`}
            >
              Deposit
            </Button>
            
            <button className="text-trade-muted hover:text-trade-text p-1 transition-colors">
              <Bell className="h-4 w-4 md:h-5 md:w-5" />
            </button>

            {/* Account Dropdown (Desktop Only) */}
            <div className="hidden md:block">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="text-trade-muted hover:text-trade-text p-1 ml-1 outline-none">
                    <User className="h-5 w-5" />
                  </button>
                </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-trade-panel border-trade-border text-trade-text rounded-xl p-2 mt-2 shadow-2xl">
                <div className="px-2 py-2 mb-1">
                  <div className="font-bold text-sm text-trade-text">{profile?.full_name || "Trader"}</div>
                  <div className="text-[11px] text-trade-muted truncate">{user?.email}</div>
                </div>
                <DropdownMenuSeparator className="bg-trade-border mb-2" />
                <DropdownMenuItem className="focus:bg-trade-active focus:text-trade-text cursor-pointer py-2.5 rounded-lg gap-3">
                  <User className="h-4 w-4 text-trade-muted" /> <span className="text-sm">Edit Profile</span>
                </DropdownMenuItem>
                <DropdownMenuItem className="focus:bg-trade-active focus:text-trade-text cursor-pointer py-2.5 rounded-lg gap-3">
                  <Lock className="h-4 w-4 text-trade-muted" /> <span className="text-sm">Change Password</span>
                </DropdownMenuItem>
                <DropdownMenuItem className="focus:bg-trade-active focus:text-trade-text cursor-pointer py-2.5 rounded-lg gap-3">
                  <ShieldCheck className="h-4 w-4 text-trade-muted" /> <span className="text-sm">Two-Factor Auth</span>
                </DropdownMenuItem>
                <DropdownMenuItem className="focus:bg-trade-active focus:text-trade-text cursor-pointer py-2.5 rounded-lg gap-3">
                  <UserCheck className="h-4 w-4 text-trade-muted" /> <span className="text-sm">Verify Identity</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-trade-border my-2" />
                <DropdownMenuItem 
                  className="focus:bg-red-500/10 focus:text-red-400 text-red-400 cursor-pointer py-2.5 rounded-lg gap-3"
                  onClick={async () => { await signOut(); navigate({ to: "/" }); }}
                >
                  <LogOut className="h-4 w-4" /> <span className="text-sm font-medium">Sign Out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </div>
          </div>
        </header>

        {/* TagOption Official Bottom Nav (Mobile) */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[60px] border-t border-white/5 bg-[#141722] flex items-center justify-around px-4 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.5)]">
          <Link 
            to="/app/trade" 
            className={`flex flex-col items-center justify-center gap-1 w-16 transition-all active:scale-95 ${location.pathname === "/app/trade" ? "text-[#3b82f6]" : "text-trade-muted"}`}
          >
            <LineChart className="h-5 w-5 md:h-6 md:w-6" />
            <span className="text-[10px] font-semibold">Trade</span>
          </Link>
          
          <button className="flex flex-col items-center justify-center gap-1 w-16 transition-all active:scale-95">
            <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-pink-500 via-orange-400 to-amber-500 p-[1px] shadow-[0_0_15px_rgba(236,72,153,0.2)]">
              <div className="w-full h-full bg-[#141722] rounded-[9px] flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-pink-500" />
              </div>
            </div>
            <span className="text-[10px] font-bold text-pink-500">AI</span>
          </button>

          <Link 
            to="/app/history" 
            className={`flex flex-col items-center justify-center gap-1 w-16 transition-all active:scale-95 ${location.pathname === "/app/history" ? "text-[#3b82f6]" : "text-trade-muted"}`}
          >
            <History className="h-5 w-5 md:h-6 md:w-6" />
            <span className="text-[10px] font-semibold">Positions</span>
          </Link>
        </nav>

        <main className={`relative ${isTradeRoute ? 'flex-1 min-h-0 overflow-hidden' : 'flex-1 pb-[60px] md:pb-0'}`}>{children}</main>
      </div>

      {/* Demo → Deposit prompt */}
      <Dialog open={promptOpen} onOpenChange={(o) => { if (!o) { setPromptOpen(false); resetDemoWins(); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">🎉 You're on a winning streak!</DialogTitle>
            <DialogDescription className="text-sm">
              You've won {demoWins} demo trades in a row. Imagine if those wins were <span className="font-semibold text-foreground">real money</span>.
              <br /><br />
              Deposit a minimum of <span className="font-bold text-blue-400">$10</span> to switch to Live and start earning real payouts now.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="ghost" onClick={() => { setPromptOpen(false); resetDemoWins(); }}>Keep practising</Button>
            <Button
              onClick={() => { setPromptOpen(false); resetDemoWins(); navigate({ to: "/app/wallet" }); }}
              className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white hover:opacity-90"
            >
              <ArrowDownToLine className="mr-1.5 h-4 w-4" /> Deposit $10+ now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
