import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPassword } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

type Search = Promise<{ token?: string | string[] }>;

async function Screen({ searchParams }: { searchParams: Search }) {
  const { token } = await searchParams;
  return <ResetPassword token={typeof token === "string" && token ? token : null} />;
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="text-ink-soft">Checking your link</p>}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}
