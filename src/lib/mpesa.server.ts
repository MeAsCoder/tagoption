import { createHmac } from "node:crypto";

/**
 * Strips formatting and ensures the phone is in the 254XXXXXXXXX format.
 */
export function sanitizePhone(phone: string): string {
  let cleaned = phone.replace(/[^\d]/g, "");
  if (cleaned.startsWith("0")) cleaned = "254" + cleaned.slice(1);
  if (cleaned.startsWith("7") || cleaned.startsWith("1")) cleaned = "254" + cleaned;
  
  if (!/^254[17]\d{8}$/.test(cleaned)) {
    throw new Error("Invalid M-Pesa phone number. Format must be 2547XXXXXXXX or 2541XXXXXXXX.");
  }
  return cleaned;
}

/**
 * Generates a SHA-256 HMAC signature for callback verification.
 * IMPORTANT: reads WEBHOOK_SECRET dynamically (not at module load time)
 * to avoid cold-start race conditions on serverless platforms.
 */
export function generateHmacSignature(depositId: string): string {
  const secret = process.env.WEBHOOK_SECRET; // read fresh every call
  if (!secret) return "UNSECURED";
  return createHmac("sha256", secret)
    .update(depositId)
    .digest("hex");
}
