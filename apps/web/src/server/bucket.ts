/** Files in a private Supabase bucket. Only our server talks to it; people still get files through /api/files, which checks who is asking. */
import { env } from "./env.ts";

export class BucketError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function bucket(url = env.supabaseUrl, key = env.supabaseKey, name = env.bucket) {
  if (!url && !key) return null;
  if (!url || !key) throw new Error("Set both SUPABASE_URL and SUPABASE_SECRET_KEY, or neither.");
  if (key.startsWith("sb_publishable_")) throw new Error("SUPABASE_SECRET_KEY must be the secret key, not the publishable one.");
  const ask = async (method: string, path: string, body?: Buffer | object, headers: Record<string, string> = {}) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(`${url}/storage/v1/${path}`, {
      method, signal: AbortSignal.timeout(60_000), redirect: "error",
      // The older kind of key is a signed token, which is also expected here. The new kind must not be sent this way.
      headers: { apikey: key, ...(key.startsWith("eyJ") && { Authorization: `Bearer ${key}` }), ...(body && { "Content-Type": raw ? "application/octet-stream" : "application/json" }), ...headers },
      body: raw ? new Uint8Array(body) : body && JSON.stringify(body),
    });
    if (res.ok) return res;
    const why = await res.json().catch(() => ({})) as { message?: string; statusCode?: string };
    throw new BucketError(Number(why.statusCode) || res.status, `Supabase storage: ${why.message ?? res.status}`);
  };
  return {
    save: async (at: string, data: Buffer, replace = false) => { await ask("POST", `object/${name}/${at}`, data, { "x-upsert": String(replace), "cache-control": "no-store" }); },
    load: async (at: string) => Buffer.from(await (await ask("GET", `object/${name}/${at}`)).arrayBuffer()),
    remove: async (at: string) => { await ask("DELETE", `object/${name}`, { prefixes: [at] }); },
    /** Makes the bucket when it is missing, and refuses one that anyone could read. */
    prepare: async (maxBytes: number) => {
      const found = await ask("GET", `bucket/${name}`).then((r) => r.json() as Promise<{ public: boolean }>, (e) => { if (e.status === 404) return null; throw e; });
      if (found?.public) throw new Error(`The bucket "${name}" is public, so anyone could open your customers' files. Make it private in Supabase, then run this again.`);
      if (!found) await ask("POST", "bucket", { id: name, name, public: false, file_size_limit: maxBytes });
      return !found;
    },
  };
}
