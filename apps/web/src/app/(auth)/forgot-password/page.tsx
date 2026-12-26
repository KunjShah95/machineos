import type { Metadata } from "next";
import { ForgotPassword } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return <ForgotPassword />;
}
