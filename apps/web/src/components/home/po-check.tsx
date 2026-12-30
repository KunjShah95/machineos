"use client";

import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useCalm } from "@/lib/calm";
import { Status } from "../ui";

const rows = [
  { term: "Quantity", quote: "5 machines", po: "5 machines", kind: "ok" },
  { term: "Advance", quote: "50%", po: "30%", kind: "review" },
  { term: "Delivery", quote: "45 days", po: "30 days", kind: "review" },
  { term: "Installation", quote: "Excluded", po: "Included", kind: "review" },
  { term: "Warranty", quote: "12 months", po: "18 months", kind: "review" },
] as const;

/** Pinned while a scan line reads the PO. Scroll position is the reader's place in the document. */
export function PoCheck() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useCalm();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const scan = useTransform(scrollYProgress, [0.05, 0.8], [0, 1], { clamp: true });
  const top = useTransform(scan, (v) => `${v * 100}%`);
  const [scrolled, setScrolled] = useState(0);
  useMotionValueEvent(scan, "change", (v) => setScrolled(Math.min(rows.length, Math.floor(v * rows.length + 0.35))));
  const checked = reduce ? rows.length : scrolled;
  const changed = rows.slice(0, checked).filter((r) => r.kind === "review").length;

  return (
    <section ref={ref} id="po-check" className={reduce ? "py-24" : "h-[260vh]"}>
      <div className={reduce ? "" : "sticky top-18 flex min-h-[calc(100dvh-4.5rem)] items-center py-10"}>
        <div className="shell">
          <h2 className="type-line lg:whitespace-nowrap">Every PO is checked line by line against your quote before anyone accepts it.</h2>

          <div className="relative mt-8 sm:mt-10">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="type-data text-base text-ink-soft">
                  <th scope="col" className="w-[30%] pb-3 sm:w-[26%] font-medium">Term</th>
                  <th scope="col" className="w-[23%] pb-3 sm:w-[25%] font-medium">You quoted</th>
                  <th scope="col" className="w-[23%] pb-3 sm:w-[25%] font-medium">PO says</th>
                  <th scope="col" className="pb-3 font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const done = i < checked;
                  const flagged = done && r.kind === "review";
                  return (
                    <tr key={r.term} className={`border-t border-line transition-colors duration-300 ${flagged ? "bg-review-tint/60" : ""}`}>
                      <th scope="row" className="py-3 pl-2 text-base font-medium sm:py-4 sm:text-lg">{r.term}</th>
                      <td className="type-data text-[clamp(1.05rem,2.5vw,1.9rem)] leading-tight">{r.quote}</td>
                      <td className={`type-data text-[clamp(1.05rem,2.5vw,1.9rem)] leading-tight ${flagged ? "font-bold" : ""}`}>{r.po}</td>
                      <td>
                        <span className={`inline-block transition-[opacity,scale] duration-300 ease-feed ${done ? "scale-100 opacity-100" : "scale-125 opacity-0"}`}>
                          <Status kind={r.kind}>{r.kind === "ok" ? "Matched" : "Review"}</Status>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!reduce && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-9 bottom-0">
                <motion.div style={{ top }} className="absolute inset-x-0 h-0.5 bg-thread shadow-[0_-26px_30px_4px_rgb(27_63_214/0.16)]" />
              </div>
            )}
          </div>

          <p className="type-sub mt-7">
            {checked === rows.length ? "Order held until someone approves the 4 changes." : `${changed} ${changed === 1 ? "change" : "changes"} found so far`}
          </p>
        </div>
      </div>
    </section>
  );
}
