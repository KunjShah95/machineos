import type { Metadata } from "next";
import { JobPage } from "@/components/public/job";

export const metadata: Metadata = { title: "Job card" };

export default function Page() {
  return <JobPage />;
}
