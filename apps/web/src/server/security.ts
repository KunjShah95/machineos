import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { env } from "./env.ts";

/** An error whose message is safe and useful to show the user. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 64, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }, (e, key) => (e ? reject(e) : resolve(key))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
}

/** Does the same work for unknown emails, so timing doesn't reveal which ones exist. */
export async function passwordOk(stored: string | undefined, given: string) {
  const [salt, key] = (stored ?? `${"A".repeat(22)}==.${"A".repeat(86)}==`).split(".").map((x) => Buffer.from(x, "base64"));
  return timingSafeEqual(await derive(given, salt), key) && stored !== undefined;
}

export const newToken = () => randomBytes(32).toString("base64url");
export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export function same(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export function signatureOk(body: Buffer, header: string | null, secret = env.metaAppSecret) {
  if (!secret || !header) return false;
  return same(header, `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
}

function key() {
  const k = Buffer.from(env.tokenKey, "base64");
  if (k.length !== 32) throw new HttpError(503, "TOKEN_KEY is not set on the server, so WhatsApp tokens can't be stored safely.");
  return k;
}
export function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
export function unseal(sealed: string) {
  const b = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

const attempts = new Map<string, number[]>();
/** Per process. Move to a shared store before running several servers. */
export function throttle(id: string, limit = 10) {
  const now = Date.now();
  if (attempts.size > 5000) attempts.clear();
  const recent = (attempts.get(id) ?? []).filter((t) => t > now - 60_000);
  if (recent.length >= limit) throw new HttpError(429, "Too many attempts. Wait a minute, then try again.");
  attempts.set(id, [...recent, now]);
}
