"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Eye, EyeSlash, WarningCircle } from "@phosphor-icons/react";
import type { ApiResult } from "@/lib/api";
import type { Check } from "@/lib/validate";
import { Button } from "./ui";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "tel" | "textarea";
  autoComplete?: string;
  hint?: string;
  aside?: ReactNode;
  check?: Check;
  inputMode?: "numeric";
  maxLength?: number;
};

type Props = {
  fields: FieldSpec[];
  submit: string;
  pending: string;
  onSubmit: (values: Record<string, string>) => Promise<ApiResult>;
  onSuccess: (values: Record<string, string>) => void;
  /** Share of fields that are valid, 0..1. Drives the seam on the auth pages. */
  onProgress?: (share: number) => void;
  children?: ReactNode;
};

const inputStyle =
  "w-full rounded-label border border-[#7d8a96] bg-paper px-4 text-lg transition-colors hover:border-ink focus:border-thread focus:outline-2 focus:outline-offset-0 focus:outline-thread aria-invalid:border-block";

export function Form({ fields, submit, pending, onSubmit, onSuccess, onProgress, children }: Props) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, ""])));
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const update = (f: FieldSpec, value: string) => {
    const next = { ...values, [f.name]: value };
    setValues(next);
    if (errors[f.name]) setErrors({ ...errors, [f.name]: f.check?.(value, next) ?? null });
    onProgress?.(fields.filter((x) => next[x.name] && !x.check?.(next[x.name], next)).length / fields.length);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found = Object.fromEntries(fields.map((f) => [f.name, f.check?.(values[f.name], values) ?? null]));
    setErrors(found);
    setFailure(null);
    const first = fields.find((f) => found[f.name]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first.name}"]`)?.focus();
      return;
    }
    setBusy(true);
    const trap = formRef.current?.querySelector<HTMLInputElement>('[name="website"]')?.value;
    const result = await onSubmit(trap ? { ...values, website: trap } : values);
    setBusy(false);
    if (result.ok) onSuccess(values);
    else setFailure(result.message);
  };

  return (
    <form ref={formRef} onSubmit={send} noValidate aria-busy={busy} className="space-y-6">
      {fields.map((f) => {
        const error = errors[f.name];
        const fieldId = `${id}-${f.name}`;
        const shared = {
          id: fieldId,
          name: f.name,
          value: values[f.name],
          autoComplete: f.autoComplete,
          maxLength: f.maxLength,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error || f.hint ? `${fieldId}-note` : undefined,
        };
        return (
          <div key={f.name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-4">
              <label htmlFor={fieldId} className="font-semibold">{f.label}</label>
              {f.aside}
            </div>
            {f.type === "textarea" ? (
              <textarea {...shared} rows={3} onChange={(e) => update(f, e.target.value)} className={`${inputStyle} py-3`} />
            ) : (
              <div className="relative">
                <input {...shared} type={shown[f.name] ? "text" : (f.type ?? "text")} inputMode={f.inputMode} onChange={(e) => update(f, e.target.value)} className={`${inputStyle} h-13 ${f.type === "password" ? "pr-14" : ""}`} />
                {f.type === "password" && (
                  <button type="button" onClick={() => setShown({ ...shown, [f.name]: !shown[f.name] })} aria-label={shown[f.name] ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-13 place-items-center text-ink-soft hover:text-ink">
                    {shown[f.name] ? <EyeSlash size={22} /> : <Eye size={22} />}
                  </button>
                )}
              </div>
            )}
            {(error || f.hint) && (
              <p id={`${fieldId}-note`} className={`mt-1.5 text-base ${error ? "font-medium text-block" : "text-ink-soft"}`}>{error || f.hint}</p>
            )}
          </div>
        );
      })}
      {children}
      <div aria-live="assertive">
        {failure && (
          <p className="flex gap-3 rounded-label bg-block-tint p-4 font-medium text-block">
            <WarningCircle size={24} aria-hidden="true" className="shrink-0" />{failure}
          </p>
        )}
      </div>
      <Button type="submit" disabled={busy} className="w-full">{busy ? pending : submit}</Button>
    </form>
  );
}
