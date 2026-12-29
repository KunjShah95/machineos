"use client";

import Link from "next/link";
import { useState } from "react";
import { Paperclip, Trash } from "@phosphor-icons/react";
import { api, taskStages, upload, useApi, useHas, type Customer, type Member, type Task } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { useAutosave } from "@/lib/keep";
import { Attachment, Dialog, Field, field, primary, Problem, quiet, Recorder, SaveNote } from "./parts";
import { ask } from "./confirm";

const next: Record<string, [label: string, stage: string]> = {
  todo: ["Start task", "doing"], doing: ["Mark done", "done"], waiting: ["Mark done", "done"], done: ["Open again", "todo"],
};

export function TaskDialog({ task, refresh, onMove, onClose }: { task: Task; refresh: () => void; onMove: (stage: string) => void; onClose: () => void }) {
  const t = useT();
  const { data: customers } = useApi<Customer[]>("customers?q=");
  const { data: team } = useApi<Member[]>("team");
  const has = useHas();
  const save = useAutosave(`tasks/${task.id}`, refresh);
  const [state, setState] = useState<{ busy?: string; error?: string }>({});
  const act = async (busy: string, work: () => Promise<unknown>) => {
    setState({ busy });
    try { await work(); setState({}); refresh(); return true; } catch (e) { setState({ error: (e as Error).message }); return false; }
  };
  const attach = (files: File[]) => act("upload", async () => { for (const f of files) await upload(`tasks/${task.id}/files`, f); });
  const close = async () => { if (await save.flush()) onClose(); };
  const [label, stage] = next[task.stage];

  return (
    <Dialog title={t("Task")} onClose={close} morph={`task-${task.id}`}>
      <form
        onSubmit={(e) => { e.preventDefault(); save.flush(); }}
        onChange={(e) => { const i = e.target as unknown as HTMLInputElement; if (i.checkValidity()) save.queue({ [i.name]: ["due_on", "customer_id", "assignee_id"].includes(i.name) ? i.value || null : i.value }); }}
        className="space-y-4"
      >
        <Field label={t("Title")}><input name="title" required maxLength={200} defaultValue={task.title} className={`${field} text-lg! font-semibold`} /></Field>
        <Field label={t("Details")}><textarea name="body" rows={3} maxLength={4096} defaultValue={task.body} className={field} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Stage")}><select key={task.stage} name="stage" defaultValue={task.stage} className={field}>{Object.entries(taskStages).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></Field>
          <Field label={t("Due date")}><input name="due_on" type="date" defaultValue={task.due_on ?? ""} className={field} /></Field>
          <Field label={t("Assigned to")}><select key={team?.length} name="assignee_id" defaultValue={task.assignee_id ?? ""} className={field}><option value="">{t("Nobody yet")}</option>{task.assignee_id && team && !team.some((m) => m.id === task.assignee_id) && <option value={task.assignee_id}>{task.assignee}</option>}{team?.filter((m) => m.active || m.id === task.assignee_id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
          <Field label={t("Priority")}><select name="priority" defaultValue={task.priority} className={field}><option value="low">{t("Low")}</option><option value="normal">{t("Normal")}</option><option value="high">{t("High")}</option></select></Field>
        </div>
        <Field label={t("Customer")}><select key={customers?.length} name="customer_id" defaultValue={task.customer_id ?? ""} className={field}><option value="">{t("None")}</option>{task.customer_id && customers && !customers.some((c) => c.id === task.customer_id) && <option value={task.customer_id}>{task.customer}</option>}{customers?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>
      </form>
      {task.machine_id && has("service") && <Link href={`/machines?m=${task.machine_id}`} transitionTypes={["nav-forward"]} className={`${quiet} mt-4`}>{t("Open machine")}</Link>}
      <section className="mt-6">
        <h3 className="font-semibold">{t("Attachments")}</h3>
        <ul className="mt-2 space-y-2">
          {task.files.map((f) => <li key={f.id} className="flex items-center gap-2"><div className="min-w-0 flex-1"><Attachment file={f} /></div><button type="button" aria-label={t("Remove {name}", { name: f.name })} disabled={!!state.busy} onClick={async () => { if (await ask(t("Remove {name}? This can't be undone.", { name: f.name }), t("Remove"))) act("remove", () => api(`files/${f.id}`, "DELETE")); }} className="grid size-11 shrink-0 place-items-center text-ink-soft hover:text-block"><Trash size={20} /></button></li>)}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className={`${quiet} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-thread`}><Paperclip size={20} aria-hidden="true" />{t(state.busy === "upload" ? "Uploading" : "Add photo or file")}<input type="file" multiple className="sr-only" disabled={!!state.busy} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) attach(f); }} /></label>
          <Recorder types={["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]} disabled={!!state.busy} onDone={(f) => attach([f])} />
        </div>
      </section>
      <div className="mt-6 space-y-3">
        <Problem>{state.error && t(state.error)}</Problem>
        <SaveNote save={save} />
        <div className="flex flex-wrap justify-between gap-3">
          <button type="button" disabled={!!state.busy} onClick={async () => { if (await save.flush()) { onMove(stage); onClose(); } }} className={primary}>{t(label)}</button>
          <button type="button" disabled={!!state.busy} onClick={async () => { if (await ask(t("Delete this task and its attachments? This can't be undone."), t("Delete")) && (await act("delete", () => api(`tasks/${task.id}`, "DELETE")))) onClose(); }} className={`${quiet} text-block`}>{t("Delete task")}</button>
        </div>
      </div>
    </Dialog>
  );
}
