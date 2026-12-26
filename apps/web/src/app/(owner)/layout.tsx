import type { Metadata } from "next";

export const metadata: Metadata = { title: "Owner", robots: { index: false } };

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh bg-cloth">{children}</main>;
}
