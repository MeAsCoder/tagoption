import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AccountMode = "demo" | "live";

type ModeContextValue = {
  mode: AccountMode;
  setMode: (m: AccountMode) => void;
  demoWins: number;
  bumpDemoWin: () => void;
  resetDemoWins: () => void;
};

const ModeContext = createContext<ModeContextValue | undefined>(undefined);

const KEY_MODE = "tagopt:mode";
const KEY_WINS = "tagopt:demoWins";

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AccountMode>("demo");
  const [demoWins, setDemoWins] = useState(0);

  useEffect(() => {
    try {
      const m = localStorage.getItem(KEY_MODE);
      if (m === "live" || m === "demo") setModeState(m);
      const w = Number(localStorage.getItem(KEY_WINS) ?? "0");
      if (Number.isFinite(w)) setDemoWins(w);
    } catch { /* ignore */ }
  }, []);

  const setMode = (m: AccountMode) => {
    setModeState(m);
    try { localStorage.setItem(KEY_MODE, m); } catch { /* ignore */ }
  };
  const bumpDemoWin = () => {
    setDemoWins((w) => {
      const n = w + 1;
      try { localStorage.setItem(KEY_WINS, String(n)); } catch { /* ignore */ }
      return n;
    });
  };
  const resetDemoWins = () => {
    setDemoWins(0);
    try { localStorage.setItem(KEY_WINS, "0"); } catch { /* ignore */ }
  };

  return (
    <ModeContext.Provider value={{ mode, setMode, demoWins, bumpDemoWin, resetDemoWins }}>
      {children}
    </ModeContext.Provider>
  );
}

export function useMode() {
  const ctx = useContext(ModeContext);
  if (!ctx) throw new Error("useMode must be used within ModeProvider");
  return ctx;
}
