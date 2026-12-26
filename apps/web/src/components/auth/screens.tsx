"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { postAuth, type ApiResult } from "@/lib/api";
import { code, email, newPassword, required, samePassword, secondCode } from "@/lib/validate";
import { Form } from "../form";
import { ButtonLink } from "../ui";
import { setAuthProgress } from "./seam-progress";

const link = "font-semibold text-thread underline decoration-2 underline-offset-4 hover:text-thread-deep";

function Screen({ title, intro, children, foot }: { title: string; intro: ReactNode; children?: ReactNode; foot?: ReactNode }) {
  return (
    <>
      <h1 className="type-title">{title}</h1>
      <p className="mt-3 mb-9 text-ink-soft">{intro}</p>
      {children}
      {foot && <p className="mt-8 text-ink-soft">{foot}</p>}
    </>
  );
}

export function Login() {
  const router = useRouter();
  const [ticket, setTicket] = useState("");
  const enter = (r: ApiResult) => { if (r.ok) { if (typeof r.data?.ticket === "string") setTicket(r.data.ticket); else router.push("/dashboard"); } return r; };
  if (ticket) {
    return (
      <Screen title="Enter your code" intro="Open your authenticator app and type the 6 digits it shows. Lost your phone? Use a backup code." foot={<button type="button" onClick={() => setTicket("")} className={link}>Back to sign in</button>}>
        <Form
          key="code" submit="Sign in" pending="Checking"
          onProgress={setAuthProgress}
          onSubmit={async (v) => enter(await postAuth("login/code", { ticket, code: v.code.trim() }))}
          onSuccess={() => {}}
          fields={[{ name: "code", label: "Code", autoComplete: "one-time-code", maxLength: 12, check: secondCode }]}
        />
      </Screen>
    );
  }
  return (
    <Screen title="Sign in" intro="Use the email your admin invited." foot={<>New company? <Link href="/signup" className={link}>Create a workspace</Link></>}>
      <Form
        key="password" submit="Sign in" pending="Signing in"
        onProgress={setAuthProgress}
        onSubmit={async (v) => enter(await postAuth("login", v, { 401: "That email and password don't match. Try again or reset your password." }))}
        onSuccess={() => {}}
        fields={[
          { name: "email", label: "Email", type: "email", autoComplete: "username", check: email },
          { name: "password", label: "Password", type: "password", autoComplete: "current-password", check: required("Enter your password."), aside: <Link href="/forgot-password" className={`text-base ${link}`}>Forgot password?</Link> },
        ]}
      />
    </Screen>
  );
}

export function Invite({ token }: { token: string | null }) {
  const router = useRouter();
  const [found, setFound] = useState<ApiResult>();
  useEffect(() => { let on = true; if (token) postAuth("invite/look", { token }).then((r) => { if (on) setFound(r); }); return () => { on = false; }; }, [token]);
  const back = <Link href="/login" className={link}>Back to sign in</Link>;
  if (!token) return <Screen title="This link is incomplete" intro="Open the full link from your invite, or ask your admin for a new one." foot={back} />;
  if (!found) return <p className="text-ink-soft">Checking your invite</p>;
  if (!found.ok) return <Screen title="This invite doesn't work" intro={found.message} foot={back} />;
  const who = found.data as { company: string; email: string; name: string; role: string };
  return (
    <Screen title={`Join ${who.company}`} intro={<>You&apos;ll sign in as <strong className="text-ink">{who.email}</strong>. Your role is {who.role}.</>}>
      <Form
        submit="Join" pending="Joining"
        onProgress={setAuthProgress}
        onSubmit={(v) => postAuth("invite/accept", { token, name: v.name || who.name, password: v.password })}
        onSuccess={() => router.push("/dashboard")}
        fields={[
          { name: "name", label: "Your name", autoComplete: "name", hint: `Leave empty to use ${who.name}.` },
          { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters.", check: newPassword },
        ]}
      />
    </Screen>
  );
}

export function Signup() {
  const router = useRouter();
  return (
    <Screen title="Create your workspace" intro="You'll be the admin. Add your sales and service team after this." foot={<>Already have an account? <Link href="/login" className={link}>Sign in</Link></>}>
      <Form
        submit="Create workspace" pending="Creating workspace"
        onProgress={setAuthProgress}
        onSubmit={(v) => postAuth("signup", v, { 409: "An account with this email already exists. Sign in instead." })}
        onSuccess={() => router.push("/setup")}
        fields={[
          { name: "company", label: "Company name", autoComplete: "organization", check: required("Enter your company's name.") },
          { name: "name", label: "Your name", autoComplete: "name", check: required("Enter your name.") },
          { name: "email", label: "Work email", type: "email", autoComplete: "username", check: email },
          { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters.", check: newPassword },
        ]}
      />
    </Screen>
  );
}

export function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const back = <Link href="/login" className={link}>Back to sign in</Link>;
  if (sentTo) {
    return <Screen title="Check your email" intro={<>If <strong className="text-ink">{sentTo}</strong> has an account, a reset link is on its way. Look in spam if it hasn&apos;t arrived in a few minutes.</>} foot={back} />;
  }
  return (
    <Screen title="Reset your password" intro="Enter your email and we'll send you a link." foot={back}>
      <Form
        submit="Send reset link" pending="Sending"
        onProgress={setAuthProgress}
        onSubmit={(v) => postAuth("forgot-password", v)}
        onSuccess={(v) => setSentTo(v.email.trim())}
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "username", check: email }]}
      />
    </Screen>
  );
}

export function ResetPassword({ token }: { token: string | null }) {
  const [done, setDone] = useState(false);
  if (done) {
    return <Screen title="Password changed" intro="Sign in with your new password."><ButtonLink href="/login" className="w-full">Sign in</ButtonLink></Screen>;
  }
  if (!token) {
    return <Screen title="This link is incomplete" intro="Open the full link from your email, or ask for a new one."><ButtonLink href="/forgot-password" className="w-full">Get a new link</ButtonLink></Screen>;
  }
  return (
    <Screen title="Choose a new password" intro="This replaces your old password straight away.">
      <Form
        submit="Change password" pending="Changing password"
        onProgress={setAuthProgress}
        onSubmit={(v) => postAuth("reset-password", { token, password: v.password }, { 400: "This link has expired. Ask for a new one from the sign-in page." })}
        onSuccess={() => setDone(true)}
        fields={[
          { name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 10 characters.", check: newPassword },
          { name: "confirm", label: "Type it again", type: "password", autoComplete: "new-password", check: samePassword },
        ]}
      />
    </Screen>
  );
}

export function Verify() {
  const router = useRouter();
  return (
    <Screen title="Enter your code" intro="We emailed you 6 digits to confirm the address." foot={<Link href="/settings?s=security" className={link}>Back to settings</Link>}>
      <Form
        submit="Confirm email" pending="Checking"
        onProgress={setAuthProgress}
        onSubmit={(v) => postAuth("verify", { code: v.code })}
        onSuccess={() => router.push("/settings?s=security")}
        fields={[{ name: "code", label: "6-digit code", autoComplete: "one-time-code", inputMode: "numeric", maxLength: 6, check: code }]}
      />
    </Screen>
  );
}
