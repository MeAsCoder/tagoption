// Deriv-style contract definitions: groups, directions, payouts, and settlement.

export type ContractType =
  | "even_odd"
  | "matches_differs"
  | "over_under";

export type Direction =
  | "even" | "odd"
  | "matches" | "differs"
  | "over" | "under";

export const CONTRACT_GROUPS: { id: ContractType; label: string; sub: string; sides: { dir: Direction; label: string; tone: "call" | "put" }[]; needsBarrier?: boolean; needsDigit?: boolean }[] = [
  { id: "even_odd", label: "Even/Odd", sub: "Last digit of the closing price", sides: [
    { dir: "even", label: "Even", tone: "call" },
    { dir: "odd", label: "Odd", tone: "put" },
  ]},
  { id: "matches_differs", label: "Matches/Differs", sub: "Predict the exact last digit", needsDigit: true, sides: [
    { dir: "matches", label: "Matches", tone: "call" },
    { dir: "differs", label: "Differs", tone: "put" },
  ]},
  { id: "over_under", label: "Over/Under", sub: "Last digit over or under your pick", needsDigit: true, sides: [
    { dir: "over", label: "Over", tone: "call" },
    { dir: "under", label: "Under", tone: "put" },
  ]},
];

// Last digit derivation — Deriv style: digits 0-9 derived from price decimals.
export function lastDigit(price: number): number {
  // Use 2 decimals scaled to int and take mod 10.
  const scaled = Math.round(Math.abs(price) * 100);
  return scaled % 10;
}

// Multiplier applied to the asset's payout_pct for harder/easier contracts.
export function payoutMultiplier(c: ContractType, dir: Direction, digit?: number | null): number {
  switch (c) {
    case "even_odd": return 0.95;
    case "matches_differs": return dir === "matches" ? 8.5 : 0.12; // matches pays ~9x stake total; differs is high prob low pay
    case "over_under": {
      const d = digit ?? 5;
      // Rough fairness: 10 outcomes, "over d" wins when digit > d (so 9-d outcomes), "under d" wins when digit < d (d outcomes).
      const winsOver = Math.max(1, 9 - d);
      const winsUnder = Math.max(1, d);
      const wins = dir === "over" ? winsOver : winsUnder;
      // pay so EV ≈ stake (-5% house): payout_total = stake * 0.95 * 10 / wins  ⇒ multiplier = 0.95 * 10/wins / 0.85 (relative to base 85%)
      const base = 0.85;
      const target = (0.95 * 10) / wins; // total return multiplier on stake
      return Math.max(0.1, (target - 1) / base);
    }
  }
}

export function settleContract(args: {
  contract: ContractType;
  direction: Direction;
  open_price: number;
  close_price: number;
  high?: number; low?: number; // for touch contracts (max/min during life)
  barrier?: number | null;
  digit_prediction?: number | null;
}): { won: boolean; tie: boolean; close_digit: number } {
  const { contract, direction, open_price, close_price, digit_prediction } = args;
  const close_digit = lastDigit(close_price);
  let won = false;
  let tie = false;
  switch (contract) {
    case "even_odd":
      won = direction === "even" ? close_digit % 2 === 0 : close_digit % 2 === 1;
      break;
    case "matches_differs": {
      const d = Number(digit_prediction);
      won = direction === "matches" ? close_digit === d : close_digit !== d;
      break;
    }
    case "over_under": {
      const d = Number(digit_prediction);
      won = direction === "over" ? close_digit > d : close_digit < d;
      break;
    }
  }
  return { won, tie, close_digit };
}
