import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

// Display currency context — all balances/stakes are stored in USD internally.
// This wraps formatting so the user can see equivalents in their preferred currency.
// NOTE: payment gateways are NOT affected by display currency. M-Pesa always charges KES,
// CoinPayments always charges USD. We only translate the *display*.

export type DisplayCurrency = "USD" | "KES" | "GBP" | "EUR" | "NGN" | "ZAR" | "UGX" | "TZS";

// Approximate FX rates relative to 1 USD. These are display-only — adjust as needed.
export const FX_RATES: Record<DisplayCurrency, number> = {
  USD: 1,
  KES: 129,
  GBP: 0.79,
  EUR: 0.92,
  NGN: 1600,
  ZAR: 18.5,
  UGX: 3700,
  TZS: 2600,
};

export const CURRENCY_LABELS: Record<DisplayCurrency, string> = {
  USD: "US Dollar",
  KES: "Kenyan Shilling",
  GBP: "British Pound",
  EUR: "Euro",
  NGN: "Nigerian Naira",
  ZAR: "South African Rand",
  UGX: "Ugandan Shilling",
  TZS: "Tanzanian Shilling",
};

export const CURRENCY_SYMBOLS: Record<DisplayCurrency, string> = {
  USD: "$",
  KES: "KSh",
  GBP: "£",
  EUR: "€",
  NGN: "₦",
  ZAR: "R",
  UGX: "USh",
  TZS: "TSh",
};

type CurrencyContextValue = {
  currency: DisplayCurrency;
  setCurrency: (c: DisplayCurrency) => void;
  rate: number; // USD -> selected
  /** Convert a USD amount → display currency number (no formatting). */
  convertFromUSD: (usd: number) => number;
  /** Convert from display currency → USD. */
  convertToUSD: (amount: number) => number;
  /** Format a USD-stored amount in the selected display currency. */
  fmtMoney: (usd: number, opts?: { digits?: number }) => string;
};

const CurrencyContext = createContext<CurrencyContextValue | undefined>(undefined);

const KEY = "tagopt:currency";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<DisplayCurrency>("USD");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY) as DisplayCurrency | null;
      if (saved && saved in FX_RATES) setCurrencyState(saved);
    } catch { /* ignore */ }
  }, []);

  const setCurrency = (c: DisplayCurrency) => {
    setCurrencyState(c);
    try { localStorage.setItem(KEY, c); } catch { /* ignore */ }
  };

  const rate = FX_RATES[currency];
  const convertFromUSD = (usd: number) => usd * rate;
  const convertToUSD = (amount: number) => amount / rate;

  const fmtMoney = (usd: number, opts?: { digits?: number }) => {
    const n = convertFromUSD(usd);
    const digits = opts?.digits ?? (currency === "KES" || currency === "NGN" || currency === "UGX" || currency === "TZS" ? 0 : 2);
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(n);
    } catch {
      // Fallback for currencies Intl might not have symbol for
      const sym = CURRENCY_SYMBOLS[currency];
      return `${sym} ${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
    }
  };

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, rate, convertFromUSD, convertToUSD, fmtMoney }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be used within CurrencyProvider");
  return ctx;
}
