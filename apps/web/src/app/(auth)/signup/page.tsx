import type { Metadata } from "next";
import { Signup } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Create workspace" };

export default function Page() {
  return <Signup />;
}
