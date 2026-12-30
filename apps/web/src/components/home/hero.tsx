"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { Cloth } from "../cloth";
import { ButtonLink, Status, StitchBorder } from "../ui";

const stages = [
  { name: "Inquiry", line: "Came in on WhatsApp, 9:42 am", rows: [["Needs", "5 double-needle machines"], ["For", "FIBC jumbo bags"], ["Missing", "Motor voltage"]], status: ["review", "One question to ask"] },
  { name: "Quotation", line: "Q-0147, revision 2", rows: [["Taxable value", "₹9,20,000"], ["GST at 18%", "₹1,65,600"], ["Total", "₹10,85,600"]], status: ["ok", "Approved by owner"] },
  { name: "PO", line: "Checked against Q-0147", rows: [["Quantity", "5, same as quote"], ["Advance", "30%, quoted 50%"], ["Warranty", "18 months, quoted 12"]], status: ["review", "Held for review"] },
  { name: "Machine", line: "First of five dispatched", rows: [["Serial", "FB22-00318"], ["Installed at", "Pipodara, Surat"], ["Warranty ends", "14 Mar 2028"]], status: ["ok", "Nameplate QR live"] },
  { name: "Service", line: "Raised from the nameplate QR", rows: [["Problem", "Lower thread breaking"], ["Warranty", "Covered"], ["Engineer", "Visit on Thursday"]], status: ["ok", "Assigned"] },
] as const;

export function Hero() {
  const [stage, setStage] = useState(0);
  const [auto, setAuto] = useState(true);
  const reduce = useReducedMotion();
  const sewn = useMotionValue(0.2);

  useEffect(() => {
    sewn.set((stage + 1) / stages.length);
    if (!auto || reduce || stage === stages.length - 1) return;
    const id = setTimeout(() => setStage(stage + 1), 2800);
    return () => clearTimeout(id);
  }, [stage, auto, reduce, sewn]);

  const s = stages[stage];

  return (
    <section className="relative isolate overflow-hidden">
      <Cloth sewn={sewn} calm={0.05} className="absolute inset-0 -z-10 size-full" />
      <div className="shell grid min-h-[calc(100dvh-4.5rem)] items-center gap-12 py-14 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div>
          <h1 className="type-hero max-w-[12ch]">The job card that never gets lost</h1>
          <p className="mt-6 max-w-[34ch] text-xl leading-snug">
            MachineOS keeps inquiry, quotation, PO, machine and service history on one record, for companies that build industrial machines.
          </p>
          <div className="mt-9 flex flex-wrap gap-4">
            <ButtonLink href="/pilot">Book a pilot</ButtonLink>
            <ButtonLink href="#system" tone="paper">See the whole system</ButtonLink>
          </div>
        </div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 26, rotate: 1.5 }}
          animate={{ opacity: 1, y: 0, rotate: -1.2 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
          className="label-shadow relative w-full max-w-[31rem] justify-self-center rounded-label bg-paper p-7 sm:p-9 lg:justify-self-end"
        >
          <StitchBorder inset={8} className="stroke-thread" />
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="type-sub">Job 0147</h2>
            <span className="type-data text-base text-ink-soft">Sample data</span>
          </div>

          <div role="tablist" aria-label="Stages of job 0147" className="mt-5 flex border-b border-line">
            {stages.map((x, i) => (
              <button
                key={x.name}
                role="tab"
                id={`stage-${i}`}
                aria-selected={i === stage}
                aria-controls="stage-panel"
                tabIndex={i === stage ? 0 : -1}
                onClick={() => { setAuto(false); setStage(i); }}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  const next = (i + step + stages.length) % stages.length;
                  setAuto(false);
                  setStage(next);
                  document.getElementById(`stage-${next}`)?.focus();
                }}
                className="type-data relative min-h-11 flex-auto px-1 text-base font-semibold text-ink-soft aria-selected:text-thread"
              >
                {x.name}
                {i === stage && <motion.span layoutId="stage-mark" className="absolute inset-x-0 -bottom-px h-[3px] bg-thread" />}
              </button>
            ))}
          </div>

          <div id="stage-panel" role="tabpanel" aria-labelledby={`stage-${stage}`} className="min-h-[14.5rem] pt-5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={s.name}
                initial={{ opacity: 0, x: reduce ? 0 : 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: reduce ? 0 : -14 }}
                transition={{ duration: 0.2 }}
              >
                <p className="text-ink-soft">{s.line}</p>
                <dl className="mt-3 space-y-2">
                  {s.rows.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="text-ink-soft">{k}</dt>
                      <dd className="type-data text-right text-[1.2rem] font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-5"><Status kind={s.status[0]}>{s.status[1]}</Status></p>
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
