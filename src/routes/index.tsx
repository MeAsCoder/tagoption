import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { ArrowRight, Play, Zap, Shield, Globe, CreditCard, Smartphone, MessageSquare, UserPlus, Wallet, Trophy, Users, Activity, Map, Star } from "lucide-react";
import { useState, useEffect } from "react";

export const Route = createFileRoute("/")({
  component: HomePage,
});

const MARQUEE_ASSETS = [
  { sym: "BTC", price: "$65,256", change: "+2.34%", up: true, bg: "bg-warning" },
  { sym: "ETH", price: "$3,284", change: "+1.87%", up: true, bg: "bg-primary" },
  { sym: "AAPL", price: "$178.32", change: "-0.45%", up: false, bg: "bg-muted-foreground" },
  { sym: "XAU", price: "$2,324", change: "+0.89%", up: true, bg: "bg-warning" },
  { sym: "TSLA", price: "$210.15", change: "-1.2%", up: false, bg: "bg-destructive" },
  { sym: "EUR/USD", price: "1.085", change: "+0.1%", up: true, bg: "bg-success" },
  { sym: "GBP/USD", price: "1.265", change: "-0.2%", up: false, bg: "bg-success" },
];

const LIVE_TRADES = [
  { name: "Chris", time: "just now", amount: "$25", type: "Higher", up: true },
  { name: "Peter", time: "just now", amount: "$25", type: "Lower", up: false },
  { name: "Peter", time: "just now", amount: "$20", type: "Higher", up: true },
  { name: "Mike", time: "30s ago", amount: "$5", type: "Higher", up: true },
  { name: "Sarah", time: "18s ago", amount: "$200", type: "Lower", up: false },
  { name: "Maria", time: "7s ago", amount: "$20", type: "Lower", up: false },
];

const TESTIMONIALS = [
  { name: "Alex M.", country: "USA", initial: "AM", text: "Switched from three other platforms. TagOption is the fastest and most reliable by far." },
  { name: "Sarah K.", country: "UK", initial: "SK", text: "From crypto to forex, everything in one place. The interface is buttery smooth." },
  { name: "James W.", country: "Germany", initial: "JW", text: "10 years of trading experience and this is the best platform I've ever used." },
  { name: "Maria G.", country: "Brazil", initial: "MG", text: "Started with demo and now trade real money. Withdrawals are super fast!" },
  { name: "David H.", country: "Japan", initial: "DH", text: "Sub-second execution. Perfect for my scalping strategy. Highly recommended." },
  { name: "Lisa T.", country: "France", initial: "LT", text: "I trade part-time and the mobile experience is flawless. Love the simplicity." },
];

function HomePage() {
  const [activeTrades, setActiveTrades] = useState(LIVE_TRADES);
  const [chartPoints, setChartPoints] = useState([150, 80, 120, 30, 90, 50, 160, 110, 180, 140, 40, 60, 120, 20, 90, 50, 80]);
  const [currentPrice, setCurrentPrice] = useState(43266.86);

  useEffect(() => {
    const interval = setInterval(() => {
      setActiveTrades(prev => {
        const newTrades = [...prev];
        const last = newTrades.pop()!;
        newTrades.unshift({ ...last, time: "just now", amount: `$${Math.floor(Math.random() * 100) + 10}` });
        return newTrades;
      });

      setChartPoints(prev => {
        const newPoints = [...prev.slice(1)];
        const lastPoint = newPoints[newPoints.length - 1];
        // Random walk for the next point
        const nextPoint = Math.max(20, Math.min(180, lastPoint + (Math.random() - 0.5) * 40));
        newPoints.push(nextPoint);
        return newPoints;
      });

      setCurrentPrice(prev => +(prev + (Math.random() - 0.5) * 15).toFixed(2));
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const pathStr = chartPoints.map((y, i) => `${i === 0 ? 'M' : 'L'}${i * 50},${y}`).join(' ');
  const lastY = chartPoints[chartPoints.length - 1];

  return (
    <div className="min-h-screen flex flex-col bg-[#0f111a] text-white selection:bg-primary/30">
      <SiteHeader />

      {/* Hero */}
      <section className="relative pt-24 pb-16 overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-primary/20 rounded-full blur-[120px] opacity-50 pointer-events-none" />
        
        <div className="max-w-4xl mx-auto px-4 text-center relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary mb-8">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
            </span>
            Over 1 million traders and counting
          </div>
          
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6">
            Trading Made Easy, <span className="text-[#3b82f6]">Trade</span> <span className="text-[#06b6d4]">Smart</span>
          </h1>
          
          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-10">
            Trade 100+ assets worldwide with lightning execution and up to 95% returns. Start with as little as $10.
          </p>
          
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button asChild size="lg" className="w-full sm:w-auto bg-[#3b82f6] hover:bg-[#2563eb] text-white px-8 h-12 text-base rounded-lg">
              <Link to="/signup">Get Started — It's Free <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto border-border/60 hover:bg-surface h-12 px-8 text-base rounded-lg bg-transparent">
              <Link to="/demo"><Play className="mr-2 h-4 w-4" /> Try Demo</Link>
            </Button>
          </div>

          <div className="mt-12 flex flex-wrap justify-center gap-3 md:gap-6 text-sm text-muted-foreground">
            <div className="flex items-center gap-2 rounded-full border border-border/40 bg-surface/50 px-4 py-2"><Zap className="h-4 w-4 text-primary" /> &lt;1s execution</div>
            <div className="flex items-center gap-2 rounded-full border border-border/40 bg-surface/50 px-4 py-2"><Activity className="h-4 w-4 text-primary" /> Up to 95% payout</div>
            <div className="flex items-center gap-2 rounded-full border border-border/40 bg-surface/50 px-4 py-2"><Shield className="h-4 w-4 text-primary" /> Bank-level security</div>
            <div className="flex items-center gap-2 rounded-full border border-border/40 bg-surface/50 px-4 py-2"><CreditCard className="h-4 w-4 text-primary" /> Zero fees</div>
          </div>
        </div>
      </section>

      {/* Marquee Ticker */}
      <div className="w-full border-y border-border/40 bg-[#0a0c13] py-3 overflow-hidden flex whitespace-nowrap relative">
        <div className="absolute left-0 top-0 bottom-0 w-20 bg-gradient-to-r from-[#0a0c13] to-transparent z-10" />
        <div className="absolute right-0 top-0 bottom-0 w-20 bg-gradient-to-l from-[#0a0c13] to-transparent z-10" />
        <div className="flex gap-8 animate-marquee">
          {[...MARQUEE_ASSETS, ...MARQUEE_ASSETS].map((a, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className={`w-6 h-6 rounded ${a.bg} flex items-center justify-center text-[10px] font-bold text-white`}>
                {a.sym[0]}
              </div>
              <span className="font-semibold text-sm">{a.sym}</span>
              <span className="text-sm text-muted-foreground">{a.price}</span>
              <span className={`text-xs font-medium ${a.up ? 'text-success' : 'text-destructive'}`}>{a.change}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Mock Dashboard */}
      <section className="py-12 px-4 max-w-6xl mx-auto w-full">
        <div className="rounded-2xl border border-border/40 bg-[#121520] shadow-2xl overflow-hidden grid md:grid-cols-[1fr_300px]">
          {/* Chart area */}
          <div className="p-6 relative">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded bg-warning flex items-center justify-center font-bold text-white text-xs">B</div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-lg">BTC/USD</span>
                    <span className="bg-success/20 text-success text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">Live</span>
                  </div>
                  <div className="text-xs text-muted-foreground">Bitcoin / US Dollar</div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-bold text-[#f43f5e]">${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <div className="text-success text-sm font-medium">+0.02%</div>
              </div>
            </div>
            
            <div className="relative h-64 w-full">
              {/* Fake chart */}
              <svg viewBox="0 0 800 200" className="w-full h-full preserve-aspect-ratio-none transition-all duration-1000 ease-linear">
                <defs>
                  <linearGradient id="chartG" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22c55e" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={`${pathStr} L800,200 L0,200 Z`} fill="url(#chartG)" className="transition-all duration-1000 ease-linear" />
                <path d={pathStr} fill="none" stroke="#22c55e" strokeWidth="3" className="transition-all duration-1000 ease-linear" />
                
                {/* Current price line */}
                <line x1="0" y1={lastY} x2="800" y2={lastY} stroke="#22c55e" strokeWidth="1" strokeDasharray="4 4" opacity="0.5" className="transition-all duration-1000 ease-linear" />
                <circle cx="800" cy={lastY} r="4" fill="#22c55e" className="transition-all duration-1000 ease-linear" />
                <rect x="730" y={lastY - 10} width="70" height="20" fill="#22c55e" rx="4" className="transition-all duration-1000 ease-linear" />
                <text x="765" y={lastY + 4} fill="white" fontSize="10" textAnchor="middle" fontWeight="bold" className="transition-all duration-1000 ease-linear">${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</text>
              </svg>
            </div>
          </div>
          
          {/* Live trades sidebar */}
          <div className="border-l border-border/40 bg-[#0f111a] flex flex-col">
            <div className="p-4 border-b border-border/40 flex justify-between items-center">
              <span className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Live Trades</span>
              <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            </div>
            <div className="flex-1 overflow-hidden flex flex-col p-4 gap-3">
              {activeTrades.map((t, i) => (
                <div key={i} className="flex items-center justify-between text-sm animate-in fade-in slide-in-from-right-4 duration-500">
                  <div className="flex items-center gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${t.up ? 'bg-success/20 text-success' : 'bg-destructive/20 text-destructive'}`}>
                      {t.up ? '↑' : '↓'}
                    </div>
                    <div>
                      <div className="font-medium text-gray-200">{t.name}</div>
                      <div className="text-[10px] text-muted-foreground">{t.time}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-bold ${t.up ? 'text-success' : 'text-destructive'}`}>{t.amount}</div>
                    <div className="text-[10px] text-muted-foreground">{t.type}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-4 pt-0">
              <Button className="w-full bg-[#3b82f6] hover:bg-[#2563eb] text-white">Start Trading</Button>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-24 bg-[#0a0c13]">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-16">
            <div className="text-xs font-bold tracking-wider text-primary uppercase mb-3">Platform</div>
            <h2 className="text-3xl md:text-5xl font-bold">Built for serious traders</h2>
          </div>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: Zap, title: "Blazing Fast", desc: "Trades execute in under 1 second. Zero lag, zero requotes." },
              { icon: Shield, title: "Fully Secured", desc: "256-bit SSL encryption and segregated client accounts." },
              { icon: Globe, title: "100+ Markets", desc: "Forex, crypto, stocks, indices, commodities — all in one place." },
              { icon: CreditCard, title: "No Hidden Fees", desc: "Zero fees on deposits and withdrawals. What you see is what you get." },
              { icon: Smartphone, title: "Trade Anywhere", desc: "Responsive web app works perfectly on any device, any screen." },
              { icon: MessageSquare, title: "24/7 Support", desc: "Real human support around the clock via live chat and email." },
            ].map((f, i) => (
              <div key={i} className="p-6 rounded-2xl border border-border/40 bg-[#121520] hover:border-primary/50 transition duration-300">
                <div className="w-12 h-12 rounded-xl bg-surface flex items-center justify-center mb-6">
                  <f.icon className="h-6 w-6 text-primary" />
                </div>
                <h3 className="text-xl font-bold mb-3">{f.title}</h3>
                <p className="text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3 Steps */}
      <section className="py-24">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-16">
            <div className="text-xs font-bold tracking-wider text-primary uppercase mb-3">Get Started</div>
            <h2 className="text-3xl md:text-5xl font-bold">Three steps to your first trade</h2>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8 relative">
            <div className="hidden md:block absolute top-12 left-[15%] right-[15%] h-px bg-border/60 z-0" />
            {[
              { step: 1, icon: UserPlus, title: "Sign Up", desc: "Create your free account in 30 seconds. No documents needed to start." },
              { step: 2, icon: Wallet, title: "Deposit", desc: "Fund with M-Pesa, crypto, or cards. Start from just $10." },
              { step: 3, icon: Trophy, title: "Trade & Earn", desc: "Choose an asset, predict the direction, and earn up to 95% profit." },
            ].map((s, i) => (
              <div key={i} className="relative z-10 text-center p-8 rounded-2xl border border-border/40 bg-[#121520]">
                <div className="w-8 h-8 rounded-full bg-[#06b6d4] text-white flex items-center justify-center font-bold absolute -top-4 left-1/2 -translate-x-1/2 ring-8 ring-[#0f111a]">
                  {s.step}
                </div>
                <div className="w-16 h-16 rounded-2xl bg-surface flex items-center justify-center mx-auto mb-6 mt-4">
                  <s.icon className="h-8 w-8 text-[#3b82f6]" />
                </div>
                <h3 className="text-xl font-bold mb-3">{s.title}</h3>
                <p className="text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="py-16 border-y border-border/40 bg-[#0a0c13]">
        <div className="max-w-5xl mx-auto px-4 grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          <div><Users className="w-8 h-8 text-primary mx-auto mb-4" /><div className="text-4xl font-bold mb-1">1M+</div><div className="text-sm text-muted-foreground">Active traders</div></div>
          <div><Activity className="w-8 h-8 text-primary mx-auto mb-4" /><div className="text-4xl font-bold mb-1">$2B+</div><div className="text-sm text-muted-foreground">Total traded</div></div>
          <div><Map className="w-8 h-8 text-primary mx-auto mb-4" /><div className="text-4xl font-bold mb-1">150+</div><div className="text-sm text-muted-foreground">Countries</div></div>
          <div><Star className="w-8 h-8 text-primary mx-auto mb-4" /><div className="text-4xl font-bold mb-1">4.9/5</div><div className="text-sm text-muted-foreground">User rating</div></div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-24">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-16">
            <div className="text-xs font-bold tracking-wider text-primary uppercase mb-3">Wall of Love</div>
            <h2 className="text-3xl md:text-5xl font-bold">What traders say</h2>
          </div>
          
          <div className="grid md:grid-cols-2 gap-6">
            {TESTIMONIALS.map((t, i) => (
              <div key={i} className="p-8 rounded-2xl border border-border/40 bg-[#121520] flex flex-col justify-between">
                <div>
                  <div className="flex gap-1 mb-4">
                    {[1,2,3,4,5].map(s => <Star key={s} className="w-4 h-4 fill-warning text-warning" />)}
                  </div>
                  <p className="text-lg text-gray-300 leading-relaxed mb-8">"{t.text}"</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-[#06b6d4] flex items-center justify-center font-bold text-sm text-white">
                    {t.initial}
                  </div>
                  <div>
                    <div className="font-bold">{t.name}</div>
                    <div className="text-xs text-muted-foreground">{t.country}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 px-4">
        <div className="max-w-4xl mx-auto rounded-3xl bg-gradient-to-br from-[#3b82f6] to-[#06b6d4] p-12 text-center text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
          <div className="relative z-10">
            <h2 className="text-4xl md:text-5xl font-bold mb-6">Ready to start earning?</h2>
            <p className="text-xl text-blue-100 mb-10 max-w-2xl mx-auto">Join over 1 million traders and get $10,000 in your demo account immediately.</p>
            <Button asChild size="lg" className="bg-white text-blue-600 hover:bg-gray-100 px-10 h-14 text-lg rounded-xl">
              <Link to="/signup">Create Free Account</Link>
            </Button>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
