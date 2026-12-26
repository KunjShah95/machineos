import Link from "next/link";
import type { ReactNode } from "react";

/** Dashed thread running just inside the edge of its positioned parent. */
export function StitchBorder({ inset = 5, className = "stroke-white/70" }: { inset?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute overflow-visible"
      style={{ inset, width: `calc(100% - ${inset * 2}px)`, height: `calc(100% - ${inset * 2}px)` }}
    >
      <rect width="100%" height="100%" rx="1" fill="none" strokeWidth="1.5" className={`stitch-line ${className}`} />
    </svg>
  );
}

const tones = {
  thread: { box: "bg-thread text-white hover:bg-thread-deep", stitch: "stroke-white/65" },
  paper: { box: "bg-paper text-ink hover:bg-white", stitch: "stroke-thread" },
};
type Tone = keyof typeof tones;
const shape =
  "stitch-run label-shadow relative inline-flex min-h-13 items-center justify-center gap-2 whitespace-nowrap rounded-label px-7 text-[1.0625rem] font-semibold transition-[background-color,transform] duration-200 active:translate-y-px disabled:opacity-60";

export function ButtonLink({ href, tone = "thread", children, className = "" }: { href: string; tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={`${shape} ${tones[tone].box} ${className}`}>
      {children}
      <StitchBorder className={tones[tone].stitch} />
    </Link>
  );
}

export function Button({ tone = "thread", children, className = "", ...rest }: { tone?: Tone } & React.ComponentProps<"button">) {
  return (
    <button className={`${shape} ${tones[tone].box} ${className}`} {...rest}>
      {children}
      <StitchBorder className={tones[tone].stitch} />
    </button>
  );
}

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 text-[1.35rem] font-bold tracking-tight" aria-label="MachineOS home">
      <svg viewBox="0 0 28 20" className="h-5 w-7" aria-hidden="true">
        <path d="M2 6h24M2 14h24" className="stroke-thread" strokeWidth="3.6" strokeLinecap="round" strokeDasharray="7 6" />
      </svg>
      MachineOS
    </Link>
  );
}

const statuses = {
  ok: "bg-ok-tint text-ok",
  review: "bg-review-tint text-review",
  block: "bg-block-tint text-block",
};
export function Status({ kind, children }: { kind: keyof typeof statuses; children: ReactNode }) {
  return <span className={`inline-block rounded-label px-2.5 py-0.5 text-base font-semibold ${statuses[kind]}`}>{children}</span>;
}
