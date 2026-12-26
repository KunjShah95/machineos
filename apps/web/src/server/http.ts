/** Small helpers shared by the route files. */
import { z } from "zod";
import type { User } from "./access.ts";
import { isConflict, type Tx } from "./db.ts";
import { HttpError } from "./security.ts";

export type Ctx = { request: Request; id: string; user: User; query: URLSearchParams; db: <T>(work: (tx: Tx) => Promise<T>) => Promise<T> };
export type Handler = (c: Ctx) => Promise<unknown>;

export async function read<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new HttpError(422, `Check ${String(issue.path[0] ?? "the form").replaceAll("_", " ")}: ${issue.message}.`);
}
/** Answers to a company's own extra fields. */
export const extraIn = z.record(z.string().regex(/^[a-z0-9]{1,12}$/), z.string().trim().max(500)).refine((v) => Object.keys(v).length <= 20, "too many fields");
export function must<T>(row: T | undefined, what: string): T {
  if (!row) throw new HttpError(404, `This ${what} doesn't exist any more.`);
  return row;
}
export const orConflict = (message: string) => (e: unknown): never => {
  throw isConflict(e) ? new HttpError(409, message) : e;
};
