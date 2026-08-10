// Provably-fair crash multiplier derivation, identical on client & server.
// Algorithm (industry standard "1% house edge crash"):
//   h = HMAC_SHA256(server_seed, client_seed:nonce)
//   take first 13 hex chars => integer X (0..2^52-1)
//   if X mod 33 === 0 => crash at 1.00 (instant bust, ~3% rounds)
//   else crash = floor( (100*2^52 - X) / (2^52 - X) ) / 100
// Returns multiplier with 2 decimals, minimum 1.00, capped at 1000.

export async function computeCrash(serverSeed: string, clientSeed: string, nonce: number | bigint): Promise<number> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(serverSeed),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${clientSeed}:${nonce}`));
  const bytes = new Uint8Array(sig);
  // first 13 hex chars → 52 bits
  let hex = "";
  for (let i = 0; i < 7; i++) hex += bytes[i].toString(16).padStart(2, "0");
  hex = hex.slice(0, 13);
  const X = parseInt(hex, 16);
  const max = 2 ** 52;
  if (X % 33 === 0) return 1.0;
  const m = Math.floor((100 * max - X) / (max - X)) / 100;
  return Math.max(1.0, Math.min(1000, m));
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(input));
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

// Multiplier curve as a function of elapsed seconds since round start.
// Tuned so crash times feel similar to Aviator (median ~5s, long tail).
// m(t) = e^(0.06 * t)  →  t = ln(m)/0.06
export function multiplierAt(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs) / 1000;
  return Math.exp(0.06 * t);
}
export function timeForMultiplier(m: number): number {
  return (Math.log(Math.max(1, m)) / 0.06) * 1000;
}

export function randomHex(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  let s = "";
  for (const b of arr) s += b.toString(16).padStart(2, "0");
  return s;
}
