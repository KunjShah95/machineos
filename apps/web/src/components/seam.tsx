"use client";

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";

/** Joins two sections. The twin row is sewn left to right as it crosses the screen. */
export function Seam() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.35"] });
  const clipPath = useTransform(scrollYProgress, (v) => `inset(-4px ${(1 - v) * 100}% -4px 0)`);
  return (
    <div ref={ref} aria-hidden="true" className="relative h-4">
      <motion.svg style={reduce ? undefined : { clipPath }} className="absolute inset-0 h-4 w-full">
        {[3, 13].map((y) => (
          <line key={y} x1="0" x2="100%" y1={y} y2={y} className="stroke-thread" strokeWidth="4" strokeLinecap="round" strokeDasharray="13 9" strokeDashoffset={y === 3 ? 0 : 11} />
        ))}
      </motion.svg>
    </div>
  );
}
