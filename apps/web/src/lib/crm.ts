import useSWR from "swr";
import type { Kind, Part, Settings } from "./features";
import { useStored } from "./stored";
import { currentLang } from "./i18n.ts";
import { fit } from "./photo.ts";

export type FileRef = { id: string; name: string; mime: string; size: number };
export type Customer = {
  id: string; name: string; company: string; phone: string | null; wa_user_id: string | null; email: string; city: string; notes: string;
  /** null for service staff, who don't see where a sale stands */
  stage: string | null; owner_id: string | null; owner: string | null; unread: number; last_message_at: string | null;
  last_body: string | null; last_kind: string | null; last_direction: "in" | "out" | null; extra: Record<string, string>;
};
export type Message = {
  id: string; direction: "in" | "out"; kind: string; body: string; at: string; sender: string | null; error: string | null;
  status: "received" | "queued" | "sent" | "delivered" | "read" | "failed"; files: FileRef[];
};
export type Thread = { customer: Customer; messages: Message[]; window_closes_at: string | null };
export type Task = {
  id: string; title: string; body: string; stage: string; priority: "low" | "normal" | "high"; due_on: string | null;
  customer_id: string | null; customer: string | null; assignee_id: string | null; assignee: string | null; machine_id: string | null; files: FileRef[];
};
export type Role = "admin" | "sales" | "service" | "marketing" | "accounts";
/** Only admins are sent email addresses. */
export type Member = { id: string; name: string; email?: string; role: Role; active: boolean; two_step?: boolean };
export type ChatRow = {
  id: string; kind: "direct" | "group"; name: string; last_at: string; last_kind: string | null; last_body: string | null; last_about: string | null;
  last_sender_id: string | null; last_sender: string | null; unread: number; mentioned: boolean;
};
export type Quote = { id: string; sender: string; kind: string; body: string };
export type TeamMessage = { id: string; seq: number; kind: string; body: string; about: string; at: string; sender_id: string; sender: string; quote: Quote | null; files: FileRef[] };
export type ChatMember = { id: string; name: string; role: Role; active: boolean; admin: boolean; read_seq: number };
export type TeamThread = { chat: { id: string; kind: "direct" | "group"; name: string; admin: boolean; read_seq: number }; members: ChatMember[]; messages: TeamMessage[] };
export type Job = {
  id: string; title: string; body: string; stage: string; priority: Task["priority"]; due_on: string | null;
  customer_id: string | null; customer: string | null; company: string | null; phone: string | null; city: string | null; assignee: string; machine_id: string | null;
};
type Load = { id: string; name: string; role: Role; replies: number; open: number; late: number };
type Waiting = { id: string; owner_id: string | null; name: string; company: string; at: string; body: string; kind: string };
type Due = { id: string; title: string; due_on: string; stage: string; customer: string | null };
export type Overview = {
  today: string; connected: boolean; company_ready: boolean; members: number; customers: number; waiting: Waiting[]; failed: Waiting[]; due: Due[]; later: Due[];
  team_unread: number; jobs: Job[]; workload: Load[];
};
export type Me = { id: string; name: string; role: Role; company: string; kind: Kind | ""; parts: Part[]; settings: Settings; support: string | null };

export const roles: Record<Role, string> = { admin: "Admin", sales: "Sales", service: "After-sales service", marketing: "Marketing", accounts: "Accounts" };
export const customerStages: Record<string, string> = { new: "New", qualified: "Qualified", quoted: "Quoted", follow_up: "Follow-up", won: "Won", lost: "Lost" };
export const taskStages: Record<string, string> = { todo: "To do", doing: "In progress", waiting: "Waiting", done: "Done" };

export async function api<T = unknown>(path: string, method = "GET", body?: object | FormData): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    keepalive: method === "PATCH", // lets an autosave finish if the tab is closing
    headers: body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  }).catch(() => {
    throw new Error("We couldn't reach the server. Check your connection.");
  });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load also clears cached customer data
  if (res.status === 401) window.location.assign("/login");
  const data = await res.json().catch(() => null);
  if (res.status === 413 && !data) throw new Error("That file is too big to send.");
  if (!res.ok) throw new Error(data?.message ?? "Something went wrong. Try again.");
  return data;
}

export const useMe = () => useApi<Me>("auth/me").data;
/** Whether this company uses a part of the app. The server checks it too. */
export function useHas() {
  const me = useMe();
  return (part: Part) => !!me?.parts.includes(part);
}
export const viewable = (me: Me) => (Object.keys(roles) as Role[]).filter((r) => r === "marketing" ? me.parts.includes("marketing") : r === "accounts" ? me.parts.includes("money") : true);
/** Which role's screens to show. Admins can switch; what anyone may open is still decided by their real role on the server. */
export function useView() {
  const me = useMe();
  const [saved, setView] = useStored<Role>(`view:${me?.id ?? ""}`, "admin");
  const view: Role | undefined = me && (me.role === "admin" ? (viewable(me).includes(saved) ? saved : "admin") : me.role);
  return { view, canSwitch: me?.role === "admin", setView };
}
export function useOverview() {
  const { view, canSwitch } = useView();
  return useApi<Overview>(view ? (canSwitch && view === "service" ? "overview?view=service" : "overview") : null, 10000);
}
export const useApi = <T,>(path: string | null, every = 0) =>
  useSWR<T, Error>(path, (p: string) => api<T>(p), { refreshInterval: every, keepPreviousData: false });

export async function upload(path: string, file: File) {
  const form = new FormData();
  form.set("file", await fit(file));
  return api(path, "POST", form);
}

const media: Record<string, string> = { image: "Photo", audio: "Voice message", video: "Video", document: "Document", sticker: "Sticker" };
export const snippet = (kind: string | null, body: string | null) => body || (kind ? (media[kind] ?? "Message") : "");

const formats = new Map<string, Intl.DateTimeFormat>();
const shapes: Record<string, Intl.DateTimeFormatOptions> = {
  time: { hour: "numeric", minute: "2-digit" }, day: { day: "numeric", month: "short" }, weekday: { weekday: "short" }, long: { weekday: "long", day: "numeric", month: "long" }, full: { day: "numeric", month: "short", year: "numeric" },
};
function format(date: Date, kind: string) {
  const key = `${currentLang()}-IN`;
  if (!formats.has(key + kind)) formats.set(key + kind, new Intl.DateTimeFormat(key, shapes[kind]));
  return formats.get(key + kind)!.format(date);
}
export const isToday = (at: string) => new Date(at).toDateString() === new Date().toDateString();
export const clock = (at: string) => format(new Date(at), "time");
export const dayOf = (at: string) => format(new Date(at), "day");
export const when = (at: string) => (isToday(at) ? clock(at) : dayOf(at));
export const dueDay = (d: string) => format(new Date(`${d}T00:00`), "day");
/** With the year, for dates that can be far away, such as a warranty. */
export const fullDay = (d: string) => format(new Date(`${d}T00:00`), "full");
export const weekday = (d: string) => format(new Date(`${d}T00:00`), "weekday");
export const longDay = () => format(new Date(), "long");
export const isLate = (d: string) => new Date(`${d}T23:59:59`) < new Date();
