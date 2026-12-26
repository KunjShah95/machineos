"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Stop } from "@phosphor-icons/react";
import { useT } from "@/lib/i18n";
import { field, Problem, quiet, soft } from "../crm/parts";

type Reader = (video: HTMLVideoElement) => Promise<string | undefined>;
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
/** The phone's own reader where there is one. iPhones and older phones get the same job done in JavaScript. */
async function reader(): Promise<Reader> {
  const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> } }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new Native({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = video.videoWidth * scale; canvas.height = video.videoHeight * scale;
    pen.drawImage(video, 0, 0, canvas.width, canvas.height);
    return jsQR(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
  };
}

/** Reads QR codes with the camera. A hand scanner types into the box and presses Enter, so it works too. */
export function Scanner({ onCode, busy }: { onCode: (code: string) => void; busy?: boolean }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef(onCode);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => { latest.current = onCode; });
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | undefined, stopped = false, last = { code: "", at: 0 };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
        const read = await reader(), v = video.current;
        if (stopped || !v) return stream.getTracks().forEach((x) => x.stop());
        v.srcObject = stream;
        await v.play();
        while (!stopped) {
          const code = v.videoWidth ? await read(v).catch(() => undefined) : undefined;
          // The same code stays in view for a moment after it is read.
          if (code && !stopped && (code !== last.code || Date.now() - last.at > 4000)) { last = { code, at: Date.now() }; navigator.vibrate?.(60); latest.current(code); }
          else if (code) last.at = Date.now();
          await new Promise((r) => setTimeout(r, 180));
        }
      } catch { if (!stopped) { setProblem("The camera didn't open. Allow it in your browser, or type the number below."); setOn(false); } }
    })();
    return () => { stopped = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, [on]);
  return (
    <div className="space-y-3">
      {on ? <div className="relative overflow-hidden rounded-2xl bg-ink">
        <video ref={video} playsInline muted aria-label={t("Camera")} className="aspect-square w-full object-cover sm:aspect-video" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto size-48 rounded-2xl border-4 border-white/85" />
        <button type="button" onClick={() => setOn(false)} className={`${quiet} absolute right-3 bottom-3`}><Stop size={20} weight="fill" aria-hidden="true" />{t("Stop camera")}</button>
      </div> : <button type="button" onClick={() => { setProblem(""); setOn(true); }} className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-thread bg-thread-tint text-lg font-semibold text-thread-deep hover:bg-[#cfd9fa]"><Camera size={36} aria-hidden="true" />{t("Open camera to scan")}</button>}
      <Problem>{problem && t(problem)}</Problem>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, code = String(new FormData(form).get("code")).trim(); if (code) onCode(code); form.reset(); }}>
        <input name="code" aria-label={t("Card or serial number")} placeholder={t("Or type the card or serial number")} autoComplete="off" autoCapitalize="characters" maxLength={500} className={field} />
        <button disabled={busy} className={soft}>{t("Find")}</button>
      </form>
    </div>
  );
}
