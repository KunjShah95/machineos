"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "motion/react";
import { FRAGMENT, VERTEX } from "./cloth-shader";

type Props = {
  /** 0..1 progress of the seam. The shader eases toward it. */
  sewn: MotionValue<number>;
  /** Folds appear to the right of this point (-1 left edge, 1 right edge). */
  calm?: number;
  /** [height, amplitude, frequency] of the seam, in units of canvas height. */
  seam?: [number, number, number];
  className?: string;
};

const DEFAULT_SEAM: [number, number, number] = [-0.24, 0.13, 2.1];

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.error("Cloth shader failed to compile:", gl.getShaderInfoLog(shader));
  return null;
}

/** Decorative. If WebGL is missing the page's plain cloth colour shows through. */
export function Cloth({ sewn, calm = 0, seam = DEFAULT_SEAM, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [seamHeight, seamAmp, seamFreq] = seam;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program, name);
    const uRes = u("uRes"), uDpr = u("uDpr"), uTime = u("uTime"), uSewn = u("uSewn"), uLight = u("uLight");
    gl.uniform1f(u("uCalm"), calm);
    gl.uniform3f(u("uSeam"), seamHeight, seamAmp, seamFreq);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const light = { x: -0.55, y: 0.6, tx: -0.55, ty: 0.6 };
    let progress = still.matches ? sewn.get() : 0;
    let frame = 0;
    let last = 0;
    let frameMs = 16; // running average, used to lower resolution on slow GPUs
    let visible = true;

    const draw = (now: number) => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uTime, still.matches ? 0 : now / 1000);
      gl.uniform1f(uSewn, progress);
      gl.uniform2f(uLight, light.x, light.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const size = () => {
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const loop = (now: number) => {
      const dt = Math.min(now - last, 500);
      last = now;
      frameMs += (dt - frameMs) * 0.08;
      if (frameMs > 34 && dpr > 0.5) {
        dpr = Math.max(0.5, dpr * 0.75);
        frameMs = 16;
        size();
      }
      progress += (sewn.get() - progress) * (1 - Math.exp(-dt / 360));
      const follow = 1 - Math.exp(-dt / 320);
      light.x += (light.tx - light.x) * follow;
      light.y += (light.ty - light.y) * follow;
      draw(now);
      frame = requestAnimationFrame(loop);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (still.matches) {
        progress = sewn.get();
        draw(0);
      } else if (visible) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };
    const onPointer = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      light.tx = ((event.clientX - box.left) / box.width - 0.5) * 1.5;
      light.ty = 0.35 + (0.5 - (event.clientY - box.top) / box.height) * 0.7;
    };

    const resize = new ResizeObserver(() => {
      size();
      if (still.matches) draw(0);
    });
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });

    resize.observe(canvas);
    seen.observe(canvas);
    still.addEventListener("change", sync);
    window.addEventListener("pointermove", onPointer, { passive: true });
    const stopSewn = sewn.on("change", () => still.matches && sync());

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      still.removeEventListener("change", sync);
      window.removeEventListener("pointermove", onPointer);
      stopSewn();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [sewn, calm, seamHeight, seamAmp, seamFreq]);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
