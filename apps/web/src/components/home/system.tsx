"use client";

import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useCalm } from "@/lib/calm";
import { Status, StitchBorder } from "../ui";

/** One order, in the order it happens. `today` is what the owner sees once this step is done: orders open, to buy, to collect, in the bank. */
const steps: { name: string; place: string; today: [string, string, string, string]; body: ReactNode }[] = [
  {
    name: "Tell the app", place: "lg:col-start-1 lg:row-start-1", today: ["0", "0", "₹0", "₹0"],
    body: <p className="text-[1.3rem] leading-snug font-medium">“Mehulbhai ko <Mark>5 double needle</Mark> ka quotation, <Mark>45 din</Mark> mein delivery.”</p>,
  },
  {
    name: "Quotation", place: "lg:col-start-2 lg:row-start-1", today: ["0", "0", "₹0", "₹0"],
    body: <><Rows rows={[["5 machines", "₹9,20,000"], ["GST at 18%", "₹1,65,600"], ["Total", "₹10,85,600"]]} /><Status kind="ok">Approved by owner</Status></>,
  },
  {
    name: "Order", place: "lg:col-start-3 lg:row-start-1", today: ["1", "0", "₹5,42,800", "₹5,42,800"],
    body: <><Rows rows={[["Customer said", "Yes"], ["Advance, 50%", "₹5,42,800"], ["Deliver by", "14 February"]]} /><Status kind="ok">Advance received</Status></>,
  },
  {
    name: "Stock", place: "lg:col-start-4 lg:row-start-1", today: ["1", "1", "₹5,42,800", "₹5,42,800"],
    body: <><Rows rows={[["Needle bars needed", "10"], ["In store", "6"], ["To buy", "4"]]} /><Status kind="review">Order 4 from supplier</Status></>,
  },
  {
    name: "Factory", place: "lg:col-start-4 lg:row-start-2", today: ["1", "0", "₹5,42,800", "₹5,42,800"],
    body: <Line />,
  },
  {
    name: "Dispatch", place: "lg:col-start-3 lg:row-start-2", today: ["1", "0", "₹5,42,800", "₹5,42,800"],
    body: <><Rows rows={[["Challan", "5 machines"], ["First serial", "FB22-00318"], ["Going to", "Pipodara, Surat"]]} /><Status kind="ok">On the way</Status></>,
  },
  {
    name: "Invoice and payment", place: "lg:col-start-2 lg:row-start-2", today: ["0", "0", "₹0", "₹10,85,600"],
    body: <><Rows rows={[["GST invoice", "₹10,85,600"], ["Advance", "₹5,42,800"], ["Balance paid", "₹5,42,800"]]} /><Status kind="ok">Paid in full</Status></>,
  },
  {
    name: "Service", place: "lg:col-start-1 lg:row-start-2", today: ["0", "0", "₹0", "₹10,85,600"],
    body: <><Rows rows={[["Machine", "FB22-00318"], ["Warranty", "12 months"], ["Next service", "In 90 days"]]} /><Status kind="ok">Reminder set</Status></>,
  },
];
const figures = ["Orders open", "Items to buy", "Still to collect", "Received"];

function Mark({ children }: { children: ReactNode }) {
  return <span className="bg-thread-tint px-1 underline decoration-thread decoration-dashed decoration-2 underline-offset-4">{children}</span>;
}
function Rows({ rows }: { rows: [string, string][] }) {
  return <dl className="mb-3 space-y-1 lg:mb-2 lg:space-y-0.5">{rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3"><dt className="text-base leading-tight text-ink-soft">{k}</dt><dd className="type-data text-right text-[1.1rem] font-semibold whitespace-nowrap">{v}</dd></div>)}</dl>;
}
/** Five machines moving through three jobs. */
function Line() {
  return (
    <dl className="space-y-2.5">
      {[["Cutting", 5], ["Assembly", 5], ["Testing", 5]].map(([job, done], row) => (
        <div key={job} className="flex items-center justify-between gap-3">
          <dt className="text-base text-ink-soft">{job}</dt>
          <dd className="flex gap-1.5"><span className="sr-only">{done} of 5 machines done</span>
            {[0, 1, 2, 3, 4].map((i) => <span key={i} aria-hidden="true" className="system-machine block h-6 w-5 rounded-[1px] bg-ok" style={{ transitionDelay: `${row * 260 + i * 70}ms` }} />)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The stitched thread from one label to the next: across the top row, down the right side, then back. On phones it runs straight down. */
function Thread({ after, sewn }: { after: number; sewn: boolean }) {
  const way = after < 3 ? "right" : after === 3 ? "down" : "left";
  const wide = { right: "lg:left-full lg:top-1/2 lg:h-1 lg:w-8", left: "lg:right-full lg:left-auto lg:top-1/2 lg:h-1 lg:w-8", down: "lg:left-1/2 lg:top-full lg:h-7 lg:w-1" }[way];
  const hidden = { right: "lg:[clip-path:inset(0_100%_0_0)]", left: "lg:[clip-path:inset(0_0_0_100%)]", down: "lg:[clip-path:inset(0_0_100%_0)]" }[way];
  return <span aria-hidden="true" className={`absolute top-full left-8 h-6 w-1 transition-[clip-path] duration-500 ease-feed ${wide} ${sewn ? "[clip-path:inset(0)]" : `[clip-path:inset(0_0_100%_0)] ${hidden}`} ${way === "down" ? "system-thread-down" : "system-thread-down lg:system-thread-across"}`} />;
}

/** The whole system on one board. Scrolling carries one spoken sentence through every department. */
export function System() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useCalm();
  const [at, setAt] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.25", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setAt(Math.min(steps.length - 1, Math.max(0, Math.floor(v * (steps.length + 0.6))))));
  const now = reduce ? steps.length - 1 : at;

  return (
    <section ref={ref} id="system" aria-labelledby="system-title" className={`relative -scroll-mt-4 bg-cloth-deep ${reduce ? "" : "pin:h-[430vh]"}`}>
      <div className="shell flex flex-col justify-center gap-6 pt-20 pb-6 pin:sticky pin:top-18 pin:min-h-[calc(100dvh-4.5rem)] pin:gap-5 pin:py-4">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h2 id="system-title" className="type-title lg:text-[2.5rem]">Say it once. The whole factory knows.</h2>
          <p className="max-w-[44ch] text-ink-soft lg:text-base lg:leading-snug">One order, from a spoken sentence to the first service. Your team checks each step. Sample data.</p>
        </div>

        <ol className="grid gap-6 lg:grid-cols-4 lg:grid-rows-2 lg:gap-x-8 lg:gap-y-7">
          {steps.map((s, i) => {
            const on = i <= now;
            return (
              <li key={s.name} data-on={on} aria-current={i === now && !reduce ? "step" : undefined} className={`system-step relative min-h-48 rounded-label p-5 lg:px-5 lg:py-4 transition-[background-color,box-shadow] duration-500 lg:min-h-0 ${s.place} ${on ? "label-shadow bg-paper" : "bg-cloth"}`}>
                <StitchBorder inset={5} className={`transition-[stroke] duration-500 ${i === now ? "stroke-thread" : on ? "stroke-line" : "stroke-line"}`} />
                <h3 className={`text-xl font-semibold transition-colors duration-500 ${i === now ? "text-thread" : on ? "text-ink" : "text-ink-soft"}`}>{s.name}</h3>
                <div className="system-body mt-3 lg:mt-2">{s.body}</div>
                {i < steps.length - 1 && <Thread after={i} sewn={i < now} />}
              </li>
            );
          })}
        </ol>

        <div className="label-shadow sticky bottom-3 z-10 rounded-label bg-ink px-5 py-3 text-white lg:px-7 pin:static">
          <dl aria-label="What the owner sees" className="grid grid-cols-2 gap-x-6 gap-y-2 lg:grid-cols-[1.1fr_repeat(4,1fr)] lg:items-center">
            <div className="text-lg leading-tight font-semibold max-lg:hidden"><dt>Owner&apos;s screen, right now</dt><dd className="sr-only">Changes with each step</dd></div>
            {figures.map((f, i) => (
              <div key={f} className="flex flex-col-reverse">
                <dt className="text-base leading-tight text-white/75">{f}</dt>
                <dd className="type-data relative overflow-hidden text-2xl leading-tight font-semibold">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={steps[now].today[i]} className="block" initial={reduce ? false : { y: "100%" }} animate={{ y: 0 }} exit={reduce ? undefined : { y: "-100%" }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>{steps[now].today[i]}</motion.span>
                  </AnimatePresence>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
