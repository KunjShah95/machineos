import type { Metadata } from "next";
import { Page } from "@/components/crm/page";
import { Reminders } from "@/components/crm/reminders";

export const metadata: Metadata = { title: "Reminders" };

export default function Route() {
  return <Page><Reminders /></Page>;
}
