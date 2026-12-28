/** Uploaded files: a private Supabase bucket when it is set up, else a folder on this computer. */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { bucket } from "./bucket.ts";
import { env } from "./env.ts";
import { HttpError } from "./security.ts";

/** Safe to open in the browser. Everything else is always a download. */
export const INLINE = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "audio/webm", "audio/ogg", "audio/mpeg",
  "audio/mp4", "audio/aac", "audio/amr", "video/mp4", "video/3gpp", "application/pdf",
]);
const DOCS = /\.(pdf|docx?|xlsx?|pptx?|csv|txt)$/i;
const SIGNATURES: Record<string, string> = {
  "image/jpeg": "\xff\xd8\xff", "image/png": "\x89PNG", "image/gif": "GIF8", "image/webp": "RIFF", "application/pdf": "%PDF",
};
const at = (key: string) => path.join(/* turbopackIgnore: true */ process.cwd(), env.storageDir, key);

export type Upload = { data: Buffer; mime: string; name: string };

export async function save(tenant: string, data: Buffer) {
  const key = `${tenant}/${randomUUID()}`, cloud = bucket();
  if (cloud) { await cloud.save(key, data); return key; }
  if (env.vercel) throw new HttpError(503, "File storage isn't set up on this server yet.");
  await mkdir(path.dirname(at(key)), { recursive: true });
  await writeFile(at(key), data);
  return key;
}
export const load = async (key: string): Promise<Buffer> => bucket()?.load(key) ?? readFile(at(key));
/** The record is already gone when this runs, so a file that can't be removed is only noted, not shown as a failure. */
export async function remove(key: string | null) {
  if (!key) return;
  const cloud = bucket();
  if (cloud) await cloud.remove(key).catch((e) => console.error("A file was left in storage:", e.message));
  else await rm(at(key), { force: true });
}

export async function readUpload(request: Request): Promise<Upload> {
  const limit = env.maxUploadMb * 1024 * 1024;
  if (Number(request.headers.get("content-length") ?? 0) > limit + 10_000) throw new HttpError(413, `That file is over ${env.maxUploadMb} MB.`);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) throw new HttpError(422, "Choose a file to attach.");
  if (file.size > limit) throw new HttpError(413, `That file is over ${env.maxUploadMb} MB.`);
  if (!file.size) throw new HttpError(422, "That file is empty.");
  const name = (file.name.split(/[\\/]/).pop() || "file").slice(0, 150);
  let mime = file.type.split(";")[0].trim().toLowerCase();
  if (!INLINE.has(mime)) {
    if (!DOCS.test(name)) throw new HttpError(415, "Attach an image, audio, video, PDF, Office, CSV or text file.");
    if (/\.pdf$/i.test(name)) mime = "application/pdf";
    mime ||= "application/octet-stream";
  }
  const data = Buffer.from(await file.arrayBuffer());
  const magic = SIGNATURES[mime];
  if (magic && !data.subarray(0, magic.length).equals(Buffer.from(magic, "latin1"))) throw new HttpError(415, `${name} isn't a valid ${mime.split("/")[1]} file.`);
  return { data, mime, name };
}
