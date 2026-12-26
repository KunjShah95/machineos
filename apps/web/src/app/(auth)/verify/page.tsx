import type { Metadata } from "next";
import { Verify } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Confirm email" };

export default function Page() {
  return <Verify />;
}
