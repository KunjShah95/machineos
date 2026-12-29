"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, ViewTransition } from "react";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { CheckCircle, Circle, CircleHalf, Microphone, Paperclip, PauseCircle, Plus } from "@phosphor-icons/react";
import { api, dueDay, isLate, taskStages, useApi, type Task } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Avatar, field, Loading, PageHead, primary, Problem, quiet } from "./parts";
import { TaskDialog } from "./task-dialog";
import { toast } from "./toast";

const marks = { todo: [Circle, "text-ink-soft"], doing: [CircleHalf, "text-thread"], waiting: [PauseCircle, "text-review"], done: [CheckCircle, "text-ok"] } as const;

export function Board() {
  const tr = useT();
  const router = useRouter();
  const params = useSearchParams();
  const openId = params.get("t");
  const { data, error, mutate } = useApi<Task[]>("tasks", 10000);
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState("");
  const adding = picked || (params.has("add") ? "todo" : "");
  const setAdding = (stage: string) => { setPicked(stage); if (!stage && params.has("add")) router.replace("/tasks"); };
  if (!data) return error ? <div className="p-8"><Problem>{tr(error.message)}</Problem></div> : <Loading />;
  const open = data.find((t) => t.id === openId);

  const columns = Object.entries(taskStages).map(([stage, label]) => ({
    stage, label, cards: data.filter((task) => task.stage === stage),
  }));
  const completed = columns.find(({ stage }) => stage === "done")?.cards.length ?? 0;
  const drop = ({ draggableId, source, destination }: DropResult) => {
    if (!destination || (destination.droppableId === source.droppableId && destination.index === source.index)) return;
    move(draggableId, destination.droppableId, destination.index, data);
  };
  const move = async (id: string, stage: string, index: number, now: Task[], undoable = true) => {
    const from = now.find((t) => t.id === id)!;
    const card = { ...from, stage };
    const others = now.filter((t) => t.id !== id);
    const column = others.filter((t) => t.stage === stage);
    column.splice(index, 0, card);
    setProblem("");
    const after = [...others.filter((t) => t.stage !== stage), ...column];
    mutate(after, { revalidate: false });
    try {
      await api(`tasks/${id}/move`, "POST", { stage, index });
      const back = now.filter((t) => t.stage === from.stage).findIndex((t) => t.id === id);
      if (undoable) toast(tr("Moved to {stage}", { stage: tr(taskStages[stage]) }), { label: tr("Undo"), run: () => move(id, from.stage, back, after, false) });
    } catch (e) { setProblem((e as Error).message); }
    mutate();
  };
  const add = async (e: React.FormEvent<HTMLFormElement>, stage: string) => {
    e.preventDefault();
    const form = e.currentTarget;
    const title = String(new FormData(form).get("title")).trim();
    if (!title) return;
    setProblem("");
    try { await api("tasks", "POST", { title, stage }); form.reset(); mutate(); } catch (err) { setProblem((err as Error).message); }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHead title={tr("Tasks")}><button type="button" onClick={() => setAdding("todo")} className={primary}><Plus size={20} aria-hidden="true" />{tr("Add task")}</button></PageHead>
      <div className="px-4 lg:px-6"><Problem>{problem && tr(problem)}</Problem></div>
      <div className="mx-4 mt-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-paper px-4 py-3 shadow-xs lg:mx-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <CheckCircle size={21} weight="duotone" className="shrink-0 text-ok" aria-hidden="true" />
          <span className="whitespace-nowrap text-sm font-medium">{tr("Done")} <strong className="ml-1 tabular-nums">{completed} / {data.length}</strong></span>
          <progress aria-label={tr("Done")} max={data.length || 1} value={completed} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-cloth-deep [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-ok [&::-moz-progress-bar]:bg-ok" />
        </div>
        <nav aria-label={tr("Tasks")} className="flex w-full gap-1 sm:w-auto xl:hidden">
          {columns.map(({ stage, label, cards }) => (
            <button key={stage} type="button" className="min-h-11 flex-1 rounded-lg bg-cloth px-1 text-xs font-medium hover:bg-thread-tint sm:px-3 sm:text-sm"
              onClick={() => {
                const column = document.getElementById("column-" + stage);
                column?.focus({ preventScroll: true });
                column?.scrollIntoView({ block: "nearest", inline: "start" });
              }}>
              {tr(label)} <span className="type-data block text-thread sm:inline">{cards.length}</span>
            </button>
          ))}
        </nav>
      </div>
      <DragDropContext onDragEnd={drop}>
        <div className="flex min-h-0 flex-1 snap-x scroll-px-4 gap-3 lg:scroll-px-6 overflow-x-auto p-4 lg:px-6">
          {columns.map(({ stage, label, cards }) => {
            const [Mark, tone] = marks[stage as keyof typeof marks];
            return (
              <section key={stage} id={"column-" + stage} tabIndex={-1} aria-label={tr(label)} className="relative flex w-[82vw] max-w-sm min-w-64 shrink-0 snap-start flex-col rounded-2xl border border-line bg-cloth/80 focus-visible:-outline-offset-2 sm:w-72 xl:w-auto xl:max-w-none xl:flex-1">
                <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2.5 text-[1.0625rem] font-semibold"><Mark size={20} weight={stage === "todo" ? "bold" : "fill"} className={tone} aria-hidden="true" />{tr(label)}<span className="type-data ml-auto rounded-lg border border-line bg-paper px-2 text-sm font-medium text-ink-soft">{cards.length}</span></h2>
                <Droppable droppableId={stage}>
                  {(p, s) => (
                    <ul ref={p.innerRef} {...p.droppableProps} className={`min-h-24 flex-1 overflow-y-auto px-2.5 transition-colors ${s.isDraggingOver ? "bg-thread-tint" : ""}`}>
                      {cards.map((t, i) => (
                        <Draggable key={t.id} draggableId={t.id} index={i}>
                          {(d, snap) => (
                            <li ref={d.innerRef} {...d.draggableProps} {...d.dragHandleProps} onClick={() => router.push(`/tasks?t=${t.id}`, { transitionTypes: ["open-card"] })} onKeyDown={(e) => { if (e.key === "Enter") router.push(`/tasks?t=${t.id}`, { transitionTypes: ["open-card"] }); }} className={`mb-3 rounded-xl bg-paper p-4 transition-shadow ${snap.isDragging ? "shadow-xl" : "shadow-[0_0_0_1px_var(--color-line),0_1px_2px_rgb(18_22_31/0.05)] hover:shadow-[0_0_0_1px_#c3cad5,0_3px_8px_rgb(18_22_31/0.08)]"}`}>
                              <CardBody task={t} open={t.id === openId}><p className="line-clamp-3 text-base leading-snug font-semibold break-words">{t.title}</p>
                              {t.customer && <p className="mt-1 truncate text-sm text-ink-soft">{t.customer}</p>}
                              <p className="type-data mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-line pt-3 text-sm text-ink-soft empty:hidden">
                                {t.priority === "high" && <span className="rounded-full bg-review-tint px-2 font-medium text-review">{tr("High priority")}</span>}
                                {t.due_on && <span className={stage !== "done" && isLate(t.due_on) ? "rounded-full bg-block-tint px-2 font-medium text-block" : ""}>{tr(stage !== "done" && isLate(t.due_on) ? "Late, {day}" : "Due {day}", { day: dueDay(t.due_on) })}</span>}
                                {t.files.some((f) => f.mime.startsWith("audio/")) && <Microphone size={18} role="img" aria-label={tr("Voice message")} />}
                                {t.files.length > 0 && <span className="flex items-center gap-1" aria-label={`${tr("Attachments")}: ${t.files.length}`}><Paperclip size={18} aria-hidden="true" />{t.files.length}</span>}
                                {t.assignee && <span className="ml-auto"><span className="sr-only">{t.assignee}</span><Avatar name={t.assignee} small /></span>}
                              </p></CardBody>
                            </li>
                          )}
                        </Draggable>
                      ))}
                      {p.placeholder}
                    </ul>
                  )}
                </Droppable>
                <div className="p-2.5">
                  {adding === stage ? (
                    <form onSubmit={(e) => add(e, stage)} onKeyDown={(e) => { if (e.key === "Escape") setAdding(""); }} className="space-y-2">
                      <input autoFocus name="title" aria-label={tr("Title")} placeholder={tr("What needs doing?")} maxLength={200} className={field} />
                      <div className="flex gap-2"><button className={primary}>{tr("Add")}</button><button type="button" onClick={() => setAdding("")} className={quiet}>{tr("Close")}</button></div>
                    </form>
                  ) : <button type="button" onClick={() => setAdding(stage)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-soft/40 px-2 font-medium text-ink-soft hover:border-thread hover:bg-thread-tint hover:text-thread"><Plus size={18} aria-hidden="true" />{tr("Add task")}<span className="sr-only">: {tr(label)}</span></button>}
                </div>
              </section>
            );
          })}
        </div>
      </DragDropContext>
      {open && <TaskDialog key={open.id} task={open} refresh={() => mutate()} onMove={(stage) => move(open.id, stage, 0, data)} onClose={() => router.replace("/tasks", { transitionTypes: ["close-card"] })} />}
    </div>
  );
}

/** While a card is open its dialog holds the shared name, so the card grows into it and shrinks back. */
function CardBody({ task, open, children }: { task: Task; open: boolean; children: React.ReactNode }) {
  const body = <div>{children}</div>;
  return open ? body : <ViewTransition name={`task-${task.id}`} share="morph" default="none">{body}</ViewTransition>;
}
