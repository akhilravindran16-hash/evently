import "server-only";
import QRCode from "qrcode";
import { hmac, safeEqual } from "@/lib/security/crypto";

/**
 * QR payload: EV1.<ticketId>.<signature>. The signature binds the ticket id to
 * a per-ticket secret held only in the database, so a payload cannot be forged
 * and rotating the secret (on transfer) invalidates the old QR code.
 */
export function qrPayload(ticketId: string, qrSecret: string) {
  return `EV1.${ticketId}.${hmac(`${ticketId}:${qrSecret}`, "qr").slice(0, 32)}`;
}

export function parseQrPayload(payload: string): { ticketId: string; signature: string } | null {
  const m = /^EV1\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{32})$/.exec(payload.trim());
  return m ? { ticketId: m[1], signature: m[2] } : null;
}

export function verifyQrSignature(ticketId: string, qrSecret: string, signature: string) {
  return safeEqual(qrPayload(ticketId, qrSecret).split(".")[2], signature);
}

export async function qrSvg(payload: string) {
  return QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#0A0A0B", light: "#FFFFFF" } });
}
export async function qrPng(payload: string) {
  return QRCode.toBuffer(payload, { errorCorrectionLevel: "M", margin: 1, width: 480 });
}
