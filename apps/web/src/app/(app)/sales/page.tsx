import type { Metadata } from "next";
import { Sales } from "@/components/business/sales";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Direct sales" };

export default function Route() {
  return <Page><Sales /></Page>;
}
