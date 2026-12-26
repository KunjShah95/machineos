import type { Metadata } from "next";
import { Suspense } from "react";
import { Invite } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Join your team", referrer: "no-referrer" };

type Search = Promise<{ token?: string | string[] }>;

async function Screen({ searchParams }: { searchParams: Search }) {
  const { token } = await searchParams;
  return <Invite token={typeof token === "string" && token ? token : null} />;
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="text-ink-soft">Checking your link</p>}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}
