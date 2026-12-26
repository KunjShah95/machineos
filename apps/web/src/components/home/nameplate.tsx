"use client";

import type { PointerEvent, ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

/** Metal plate that tilts under the pointer. Tilt idea from Aceternity's 3D card, rebuilt on motion values. */
export function Nameplate({ qr }: { qr: ReactNode }) {
  const reduce = useReducedMotion();
  const x = useSpring(useMotionValue(0.5), { stiffness: 140, damping: 18 });
  const y = useSpring(useMotionValue(0.3), { stiffness: 140, damping: 18 });
  const rotateY = useTransform(x, [0, 1], [-11, 11]);
  const rotateX = useTransform(y, [0, 1], [9, -9]);
  const mx = useMotionTemplate`${useTransform(x, (v) => v * 100)}%`;
  const my = useMotionTemplate`${useTransform(y, (v) => v * 100)}%`;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - box.left) / box.width);
    y.set((e.clientY - box.top) / box.height);
  };

  return (
    <div className="perspective-[1000px]" onPointerMove={move} onPointerLeave={() => { x.set(0.5); y.set(0.3); }}>
      <motion.div style={{ rotateX, rotateY, "--mx": mx, "--my": my } as never} className="nameplate relative rounded-label p-9 sm:p-11">
        {["top-3 left-3", "top-3 right-3", "bottom-3 left-3", "right-3 bottom-3"].map((c) => (
          <span key={c} aria-hidden="true" className={`rivet absolute ${c}`} />
        ))}
        <p className="text-2xl font-bold tracking-tight">Sahyog Stitching Machines</p>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <dl className="type-data space-y-2.5">
            {[["Model", "FB 2200 DN"], ["Serial", "FB22-00318"], ["Motor", "415 V, 3-phase"]].map(([k, v]) => (
              <div key={k}>
                <dt className="text-base leading-tight text-ink-soft">{k}</dt>
                <dd className="text-2xl leading-tight font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="size-36 bg-paper p-2 sm:size-40">{qr}</div>
        </div>
      </motion.div>
    </div>
  );
}
