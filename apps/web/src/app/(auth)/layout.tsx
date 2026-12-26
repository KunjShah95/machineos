import type { Metadata } from "next";
import { AuthCloth } from "@/components/auth/auth-cloth";
import { Logo } from "@/components/ui";

export const metadata: Metadata = { robots: { index: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-rows-[9rem_1fr] lg:grid-cols-[1.1fr_1fr] lg:grid-rows-1">
      <div aria-hidden="true" className="relative isolate overflow-hidden lg:sticky lg:top-0 lg:h-dvh">
        <AuthCloth />
      </div>
      <main className="flex flex-col bg-cloth px-6 py-8 sm:px-12 lg:px-16">
        <Logo />
        <div className="my-auto w-full max-w-md self-center py-10">{children}</div>
      </main>
    </div>
  );
}
