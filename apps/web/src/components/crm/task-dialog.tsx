"use client";

import Link from "next/link";
import { useState } from "react";
import { FloppyDisk, Paperclip, Trash } from "@phosphor-icons/react";
import { api, taskStages, upload, useApi, useHas, useMe, type Customer, type Member, type Task } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { useAutosave } from "@/lib/keep";
import { Attachment, Dialog, Field, field, primary, Problem, quiet, Recorder, SaveNote } from "./parts";
import { ask } from "./confirm";

const next: Record<string, [label: string, stage: string]> = {
  todo: ["Start task", "doing"], doing: ["Mark done", "done"], waiting: ["Mark done", "done"], done: ["Open again", "todo"],
};

export function TaskDialog({ task, refresh, onMove, onClose }: { task: Task; refresh: () => void; onMove: (stage: string) => void; onClose: () => void }) {
  const t = useT();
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
    <Dialog layout="drawer" title={t("Task")} onClose={close} morph={`task-${task.id}`}>
      <div className="min-h-0 flex-1 overflow-y-auto border-y border-line px-5 py-5 sm:px-7">
      <form id="edit-task"
        onSubmit={(e) => { e.preventDefault(); void close(); }}
        onChange={(e) => { const i = e.target as unknown as HTMLInputElement; if (i.checkValidity()) save.queue({ [i.name]: ["due_on", "customer_id", "assignee_id"].includes(i.name) ? i.value || null : i.value }); }}
        className="space-y-4"
      >
        <TaskFields task={task} stage={task.stage} />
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
      </div>
      <div className="space-y-2 px-5 py-3 sm:px-7">
        <Problem>{state.error && t(state.error)}</Problem>
        <SaveNote save={save} />
        <button form="edit-task" disabled={!!state.busy} className={`${primary} w-full bg-[#fa642e]! text-black! hover:bg-[#ef5722]!`}><FloppyDisk size={18} />{t("Save")}</button>
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" disabled={!!state.busy} onClick={async () => { if (await save.flush()) { onMove(stage); onClose(); } }} className={quiet}>{t(label)}</button>
          <button type="button" disabled={!!state.busy} onClick={async () => { if (await ask(t("Delete this task and its attachments? This can't be undone."), t("Delete")) && (await act("delete", () => api(`tasks/${task.id}`, "DELETE")))) onClose(); }} className={`${quiet} text-block`}><Trash size={18} />{t("Delete task")}</button>
        </div>
      </div>
    </Dialog>
  );
}

function TaskFields({ task, stage, children }: { task?: Task; stage: string; children?: React.ReactNode }) {
  const t = useT();
  const me = useMe();
  const { data: customers } = useApi<Customer[]>("customers?q=");
  const { data: team } = useApi<Member[]>("team");
  const [priority, setPriority] = useState(task?.priority ?? "normal");
  const dot = priority === "high" ? "bg-red-500" : priority === "low" ? "bg-sky-500" : "bg-amber-400";
  const control = task ? `${field} min-h-10! py-2! border-[#d3d6e0]! shadow-none!` : `${field} bg-transparent! border-[#c5dbd8]! shadow-none! focus:outline-teal-700!`;
  const customer = (
        <Field label={t("Customer")}><select key={customers?.length} name="customer_id" defaultValue={task?.customer_id ?? ""} className={control}><option value="">{t("None")}</option>{task?.customer_id && customers && !customers.some((c) => c.id === task?.customer_id) && <option value={task?.customer_id}>{task?.customer}</option>}{customers?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>
  );
  const description = (
        <Field label={t("Details")}><textarea name="body" rows={4} maxLength={4096} defaultValue={task?.body} className={control} /></Field>
  );
  return <>
    {!task && customer}
        <Field label={t("Title")}><input name="title" required maxLength={200} defaultValue={task?.title} autoFocus={!task} pattern=".*\S.*" className={control} /></Field>
    {task ? customer : description}
    {children}
    <div className="grid grid-cols-2 gap-3 max-[380px]:grid-cols-1">
          <Field label={t("Assigned to")}><select key={team?.length} name="assignee_id" defaultValue={task?.assignee_id ?? (!task && me?.role !== "admin" ? me?.id : "")} className={control}><option value="">{t("Nobody yet")}</option>{task?.assignee_id && team && !team.some((m) => m.id === task?.assignee_id) && <option value={task?.assignee_id}>{task?.assignee}</option>}{team?.filter((m) => m.active || m.id === task?.assignee_id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
          <Field label={t("Priority")}><span className="relative block">
            <span aria-hidden="true" className={`pointer-events-none absolute top-1/2 left-3 size-2.5 -translate-y-1/2 rounded-full ${dot}`} />
            <select name="priority" value={priority} onChange={(e) => setPriority(e.target.value as Task["priority"])} className={`${control} pl-8!`}><option value="low">{t("Low")}</option><option value="normal">{t("Normal")}</option><option value="high">{t("High")}</option></select>
          </span></Field>
          <Field label={t("Stage")}><select key={stage} name="stage" defaultValue={stage} className={control}>{Object.entries(taskStages).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></Field>
          <Field label={t("Due date")}><input name="due_on" type="date" defaultValue={task?.due_on ?? ""} className={control} /></Field>
    </div>
    {task && description}
  </>;
}

export function CreateTaskDialog({ stage, refresh, onClose }: { stage: string; refresh: () => void; onClose: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      let id = created;
      if (!id) {
        const values = Object.fromEntries(data);
        const result = await api<{ id: string }>("tasks", "POST", {
          ...values, due_on: values.due_on || null, customer_id: values.customer_id || null,
          assignee_id: values.assignee_id || null,
        });
        id = result.id;
        setCreated(id);
      }
      for (const file of files) {
        await upload(`tasks/${id}/files`, file);
        setFiles((pending) => pending.slice(1));
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      refresh();
      setBusy(false);
    }
  }

  return (
    <Dialog layout="create" title={t("Add task")} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit} className="flex min-h-0 flex-col">
        <div className="overflow-y-auto px-5 py-2 sm:px-7">
          <fieldset disabled={busy || !!created} className="min-w-0 space-y-4">
            <TaskFields stage={stage}>
              <Field label={t("Attachments")}>
                <input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="w-full text-sm file:mr-3 file:rounded-md file:bg-[#e6f1ef] file:px-3 file:py-2.5 hover:file:bg-[#d5e8e5]" />
              </Field>
            </TaskFields>
          </fieldset>
        </div>
        <div className="px-5 py-4 sm:px-7">
          {created && error && <p>{t("Task added")} ? {files[0]?.name}</p>}
          <Problem>{error && t(error)}</Problem>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className={quiet} onClick={onClose}>{t(created ? "Close" : "Cancel")}</button>
            <button disabled={busy} className={`${primary} bg-[#b8df61]! text-[#073d41]! hover:bg-[#a9d44d]!`}>{t(created ? busy ? "Uploading" : "Try again" : "Add task")}</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
