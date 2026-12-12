import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}
export function sha256(v: string) {
  return createHash("sha256").update(v).digest("hex");
}
export function hmac(v: string, purpose: string) {
  return createHmac("sha256", `${purpose}:${env.appSecret}`).update(v).digest("base64url");
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** Hash an IP for rate limiting / audit without storing the raw address. */
export function hashIp(ip: string | null | undefined) {
  return ip ? hmac(ip, "ip").slice(0, 24) : null;
}
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function humanCode(len: number) {
  const b = randomBytes(len);
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
}

/** Signature for guest ticket links in emails (no account needed to view tickets). */
export function guestLinkSig(reference: string) {
  return hmac(reference, "guest-link").slice(0, 32);
}
