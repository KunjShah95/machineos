import type { Metadata } from "next";
import { MachinePage } from "@/components/public/machine";

export const metadata: Metadata = { title: "Your machine" };

export default function Page() {
  return <MachinePage />;
}
