import type { Metadata } from "next";
import { Login } from "@/components/auth/screens";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return <Login />;
}
