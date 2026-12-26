import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/crm/parts";

/** The link is the key, so search engines and other sites must not learn it. */
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <main className="crm min-h-dvh bg-cloth px-4 py-8 text-base sm:py-14"><div className="mx-auto max-w-lg"><Suspense fallback={<Loading />}>{children}</Suspense></div></main>;
}
