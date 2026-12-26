import type { Metadata } from "next";
import { Track } from "@/components/public/track";

export const metadata: Metadata = { title: "Your order" };

export default function Page() {
  return <Track />;
}
