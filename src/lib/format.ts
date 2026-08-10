export const fmtUSD = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(n);

export const fmtNum = (n: number, digits = 2) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

export const fmtPrice = (n: number, category?: string) => {
  if (category === "forex") return fmtNum(n, 4);
  if (n > 1000) return fmtNum(n, 2);
  if (n > 10) return fmtNum(n, 2);
  return fmtNum(n, 4);
};
