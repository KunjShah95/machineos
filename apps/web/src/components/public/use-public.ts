import useSWR from "swr";

/** For pages opened without signing in. Unlike api(), a refusal never sends the visitor to the login page. */
export async function publicApi<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/public/${path}`, init).catch(() => { throw new Error("We couldn't reach the server. Check your connection."); });
  const data = await res.json().catch(() => null);
  if (res.status === 413 && !data) throw new Error("That file is too big to send.");
  if (!res.ok) throw new Error(data?.message ?? "Something went wrong. Try again.");
  return data;
}
export function usePublic<T>(path: string) {
  const { data, error } = useSWR<T, Error>(`public/${path}`, () => publicApi<T>(path), { shouldRetryOnError: false });
  return { data, error: data ? undefined : error?.message };
}
