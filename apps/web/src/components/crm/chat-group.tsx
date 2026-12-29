"use client";

import { useState } from "react";
import { SignOut, UserMinus, UserPlus, UsersThree } from "@phosphor-icons/react";
import { api, roles, useApi, useMe, type FileRef, type Member, type TeamThread } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Attachment, Avatar, Dialog, Field, field, Loading, primary, Problem, quiet, Saver } from "./parts";
import { ask } from "./confirm";

function Person({ name, about }: { name: string; about: string }) {
  return <span className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar name={name} /><span className="min-w-0"><strong className="block truncate text-lg font-semibold">{name}</strong><span className="block truncate text-ink-soft">{about}</span></span></span>;
}

function PickPeople({ from, picked, onPick }: { from: Member[]; picked: string[]; onPick: (ids: string[]) => void }) {
  const t = useT();
  return (
    <ul className="max-h-72 divide-y divide-line overflow-y-auto border-y border-line">
      {from.map((m) => (
        <li key={m.id}><label className="flex min-h-14 cursor-pointer items-center gap-3 px-1 py-2 hover:bg-cloth">
          <Person name={m.name} about={t(roles[m.role])} />
          <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => onPick(e.target.checked ? [...picked, m.id] : picked.filter((p) => p !== m.id))} className="size-5 accent-thread" />
        </label></li>
      ))}
    </ul>
  );
}

/** Pick one person to message them, or start a group. */
export function NewChat({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const t = useT();
  const me = useMe();
  const { data, error } = useApi<Member[]>("team");
  const [group, setGroup] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const people = data?.filter((m) => m.active && m.id !== me?.id);
  const make = async (body: object) => {
    setState({ busy: true });
    try { onMade((await api<{ id: string }>("chats", "POST", body)).id); } catch (e) { setState({ error: (e as Error).message }); }
  };
  return (
    <Dialog title={t(group ? "New group" : "New chat")} onClose={onClose}>
      <div className="space-y-4">
        <Problem>{(state.error || error) && t(state.error ?? error!.message)}</Problem>
        {!people || !me ? !error && <Loading /> : !people.length ? <p className="text-lg">{t("No teammates yet. An admin can add them on the Team page.")}</p> : group ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); make({ name, members: picked }); }}>
            <Field label={t("Group name")}><input autoFocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={field} /></Field>
            <PickPeople from={people} picked={picked} onPick={setPicked} />
            <div className="flex flex-wrap gap-3">
              <button disabled={state.busy || !picked.length || !name.trim()} className={primary}>{t("Create group")}</button>
              <button type="button" onClick={() => setGroup(false)} className={quiet}>{t("Back")}</button>
            </div>
          </form>
        ) : (
          <>
            <button type="button" onClick={() => setGroup(true)} className="flex min-h-14 w-full items-center gap-3 rounded-label px-1 text-lg font-semibold text-thread-deep hover:bg-cloth"><span className="grid size-10 place-items-center rounded-full bg-thread text-white"><UsersThree size={22} weight="fill" aria-hidden="true" /></span>{t("New group")}</button>
            <ul className="divide-y divide-line border-t border-line">{people.map((m) => <li key={m.id}><button type="button" disabled={state.busy} onClick={() => make({ user_id: m.id })} className="flex min-h-14 w-full items-center px-1 py-2 hover:bg-cloth"><Person name={m.name} about={t(roles[m.role])} /></button></li>)}</ul>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function GroupInfo({ thread, me, onChange, onClose, onLeft }: { thread: TeamThread; me: string; onChange: () => void; onClose: () => void; onLeft: () => void }) {
  const t = useT();
  const { chat, members } = thread;
  const { data: team } = useApi<Member[]>(chat.admin ? "team" : null);
  const { data: files } = useApi<FileRef[]>(`chats/${chat.id}/files`);
  const [adding, setAdding] = useState<string[] | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const act = async (path: string, body?: object) => {
    setState({ busy: true });
    try { await api(`chats/${chat.id}/${path}`, "POST", body); setState({}); return true; } catch (e) { setState({ error: (e as Error).message }); return false; }
  };
  const outside = team?.filter((m) => m.active && !members.some((x) => x.id === m.id)) ?? [];
  return (
    <Dialog title={t("Group info")} onClose={onClose}>
      <Problem>{state.error && t(state.error)}</Problem>
      {chat.admin ? (
        <div className="-mt-6"><Saver submit={t("Save name")} save={(v) => api(`chats/${chat.id}`, "PATCH", v)} after={onChange}><Field label={t("Group name")}><input name="name" required maxLength={80} defaultValue={chat.name} className={field} /></Field></Saver></div>
      ) : <p className="text-xl font-semibold">{chat.name}</p>}
      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-semibold">{t("Members: {n}", { n: members.length })}</h3>{chat.admin && !adding && outside.length > 0 && <button type="button" onClick={() => setAdding([])} className={quiet}><UserPlus size={20} aria-hidden="true" />{t("Add people")}</button>}</div>
        {adding && (
          <div className="my-3 space-y-3">
            <PickPeople from={outside} picked={adding} onPick={setAdding} />
            <p className="text-ink-soft">{t("New members only see messages sent after they join.")}</p>
            <div className="flex gap-3"><button type="button" disabled={state.busy || !adding.length} onClick={async () => { if (await act("members", { members: adding })) { setAdding(null); onChange(); } }} className={primary}>{t("Add")}</button><button type="button" onClick={() => setAdding(null)} className={quiet}>{t("Close")}</button></div>
          </div>
        )}
        <ul className="mt-2 divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex min-h-14 items-center gap-3 py-2">
              <Person name={m.id === me ? t("You") : m.name} about={[t(roles[m.role]), m.admin && t("Group admin"), !m.active && t("Deactivated")].filter(Boolean).join(", ")} />
              {chat.admin && m.id !== me && <button type="button" disabled={state.busy} aria-label={t("Remove {name}", { name: m.name })} title={t("Remove {name}", { name: m.name })} onClick={async () => { if (await ask(t("Remove {name} from this group?", { name: m.name }), t("Remove")) && (await act("remove", { user_id: m.id }))) onChange(); }} className="grid size-11 place-items-center text-ink-soft hover:text-block"><UserMinus size={20} /></button>}
            </li>
          ))}
        </ul>
      </section>
      {!!files?.length && <section className="mt-6"><h3 className="text-lg font-semibold">{t("Shared files")}</h3><ul className="mt-2 grid gap-2 sm:grid-cols-2">{files.map((f) => <li key={f.id} className="min-w-0"><Attachment file={f} /></li>)}</ul></section>}
      <button type="button" disabled={state.busy} onClick={async () => { if (await ask(t("Leave {name}? You won't see its messages any more.", { name: chat.name }), t("Leave group")) && (await act("leave"))) onLeft(); }} className={`${quiet} mt-6 text-block`}><SignOut size={20} aria-hidden="true" />{t("Leave group")}</button>
    </Dialog>
  );
}
