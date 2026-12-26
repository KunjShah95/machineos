"use client";

import { useState } from "react";
import type { ApiResult } from "@/lib/api";
import { email, phone, required } from "@/lib/validate";
import { Form } from "./form";
import { StitchBorder } from "./ui";

async function send(values: Record<string, string>): Promise<ApiResult> {
  try {
    const res = await fetch("/api/pilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    if (res.ok) return { ok: true };
    const data = await res.json().catch(() => null);
    return { ok: false, message: data?.message ?? "Your request didn't go through. Try again in a few minutes." };
  } catch {
    return { ok: false, message: "We couldn't reach the server. Check your connection and try again." };
  }
}

export function PilotForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div role="status" className="label-shadow relative self-start rounded-label bg-paper p-10 sm:p-14">
        <StitchBorder inset={9} className="stroke-thread" />
        <h2 className="type-title">Request sent</h2>
        <p className="mt-4 max-w-[40ch]">We have your details, {sentTo}. We&apos;ll call or email you to fix a time.</p>
      </div>
    );
  }

  return (
    <Form
      submit="Send pilot request"
      pending="Sending"
      onSubmit={send}
      onSuccess={(v) => setSentTo(v.name.trim())}
      fields={[
        { name: "name", label: "Your name", autoComplete: "name", check: required("Enter your name.") },
        { name: "company", label: "Company", autoComplete: "organization", check: required("Enter your company's name.") },
        { name: "phone", label: "Phone or WhatsApp", type: "tel", autoComplete: "tel", check: phone },
        { name: "email", label: "Email", type: "email", autoComplete: "email", check: email },
        { name: "machines", label: "What machines do you make?", hint: "Optional. A rough count of models helps us plan the import.", type: "textarea" },
        { name: "quotes", label: "How do you prepare quotations today?", hint: "Optional. Excel, Word, Tally or by hand are all fine.", type: "textarea" },
      ]}
    >
      <div aria-hidden="true" className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    </Form>
  );
}
