import type { Metadata } from "next";
import { Machines } from "@/components/business/machines";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Machines" };

export default function Route() {
  return <Page><Machines /></Page>;
}
