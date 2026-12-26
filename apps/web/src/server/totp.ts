/** Six-digit codes from an authenticator app (RFC 6238: SHA-1, 30 seconds). */
import { createHmac, randomBytes } from "node:crypto";
import { same } from "./security.ts";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () => randomBytes(20);
export function base32(data: Buffer) {
  const bits = [...data].map((b) => b.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((b) => LETTERS[parseInt(b.padEnd(5, "0"), 2)]).join("");
}
export function codeAt(secret: Buffer, step: number) {
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(time).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** The time step the code belongs to, or 0. Allows a phone clock 30 seconds off, and never the same code twice. */
export function matchingStep(secret: Buffer, code: string, last: number, now = Date.now()) {
  const step = Math.floor(now / 30_000);
  return [step - 1, step, step + 1].find((s) => s > last && same(codeAt(secret, s), code)) ?? 0;
}
export const newBackupCodes = () => Array.from({ length: 8 }, () => base32(randomBytes(7)).slice(0, 10).toLowerCase());
