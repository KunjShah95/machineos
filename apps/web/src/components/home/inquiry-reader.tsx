"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "@phosphor-icons/react";

type Part = string | { text: string; field: string };
type Message = {
  tab: string;
  lang: string;
  parts: Part[];
  fields: [name: string, value: string][];
  ask: string;
};

const messages: Message[] = [
  {
    tab: "Hinglish WhatsApp",
    lang: "hi-Latn",
    parts: ["Namaste sir, hume ", { text: "5 machine", field: "Quantity" }, " chahiye ", { text: "FIBC bag", field: "Application" }, " ke liye, ", { text: "double needle", field: "Needles" }, ". Delivery ", { text: "Surat", field: "Deliver to" }, ", ", { text: "March end tak", field: "Needed by" }, ". Rate bhejo."],
    fields: [["Quantity", "5"], ["Application", "FIBC jumbo bags"], ["Needles", "2"], ["Deliver to", "Surat, Gujarat"], ["Needed by", "31 March"]],
    ask: "Which stitch do you need, chain or lock? And is your supply single-phase or three-phase?",
  },
  {
    tab: "Gujarati WhatsApp",
    lang: "gu",
    parts: ["નમસ્તે, અમારે ", { text: "જમ્બો બેગ", field: "Application" }, " માટે ", { text: "૩ સિલાઈ મશીન", field: "Quantity" }, " જોઈએ છે. ", { text: "મોટર સાથે", field: "Configuration" }, " ભાવ મોકલશો."],
    fields: [["Application", "FIBC jumbo bags"], ["Quantity", "3"], ["Configuration", "With motor"]],
    ask: "Single needle or double needle? And which city should we deliver to?",
  },
  {
    tab: "Export email",
    lang: "en",
    parts: ["Dear Sir, kindly quote ", { text: "CIF Mombasa", field: "Terms" }, " for ", { text: "2 units", field: "Quantity" }, " overlock machine for ", { text: "PP woven sacks", field: "Application" }, " with ", { text: "spare kit", field: "Configuration" }, ". ", { text: "Payment by LC", field: "Payment" }, "."],
    fields: [["Terms", "CIF Mombasa"], ["Quantity", "2"], ["Application", "PP woven sacks"], ["Configuration", "With spare kit"], ["Payment", "Letter of credit"]],
    ask: "What are the sack dimensions, and what voltage and frequency does your plant run on?",
  },
];

export function InquiryReader() {
  const [active, setActive] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const m = messages[active];

  return (
    <section className="shell py-24 lg:py-32">
      <h2 className="type-line lg:whitespace-nowrap">Paste a customer&apos;s message, get the order details and what to ask back.</h2>

      <div className="mt-9 flex flex-wrap gap-2" role="group" aria-label="Example messages">
        {messages.map((x, i) => (
          <button
            key={x.tab}
            type="button"
            aria-pressed={i === active}
            onClick={() => { setActive(i); setFocus(null); }}
            className="min-h-11 rounded-label border border-line bg-paper px-4 font-medium transition-colors hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
          >
            {x.tab}
          </button>
        ))}
      </div>

      <div key={active} className="mt-8 grid gap-10 lg:grid-cols-[1.35fr_1fr] lg:gap-16">
        <blockquote lang={m.lang} className="self-start text-[clamp(1.6rem,3vw,2.6rem)] leading-[1.42] font-medium tracking-tight">
          {m.parts.map((p, i) =>
            typeof p === "string" ? (
              <span key={i}>{p}</span>
            ) : (
              <motion.mark
                key={i}
                initial={reduce ? false : { backgroundSize: "0% 100%" }}
                whileInView={{ backgroundSize: "100% 100%" }}
                viewport={{ once: true, amount: 0.8 }}
                transition={{ duration: 0.45, delay: 0.2 + i * 0.09, ease: "easeOut" }}
                className={`box-decoration-clone rounded-label bg-transparent bg-linear-to-r from-thread-tint to-thread-tint bg-no-repeat px-1 text-ink underline decoration-dashed decoration-2 underline-offset-[0.28em] transition-[text-decoration-color] ${focus && focus !== p.field ? "decoration-transparent" : "decoration-thread"}`}
              >
                {p.text}
              </motion.mark>
            ),
          )}
        </blockquote>

        <div>
          <dl onMouseLeave={() => setFocus(null)}>
            {m.fields.map(([name, value], i) => (
              <motion.div
                key={name}
                initial={reduce ? false : { opacity: 0, x: -18 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: 0.4 + i * 0.1, ease: [0.16, 1, 0.3, 1] }}
                onMouseEnter={() => setFocus(name)}
                className="flex items-baseline justify-between gap-6 rounded-label px-3 py-2 transition-colors hover:bg-thread-tint"
              >
                <dt className="text-ink-soft">{name}</dt>
                <dd className="type-data text-right text-xl font-semibold">{value}</dd>
              </motion.div>
            ))}
          </dl>
          <div className="mt-5 rounded-label bg-review-tint p-5">
            <h3 className="flex items-center gap-2 font-semibold text-review"><ArrowRight weight="bold" aria-hidden="true" /> Ask before quoting</h3>
            <p className="mt-1.5">{m.ask}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
