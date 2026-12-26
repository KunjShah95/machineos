import type { Metadata } from "next";
import { ActivityLog } from "@/components/crm/activity";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Activity log" };

export default function Route() {
  return <Page><ActivityLog /></Page>;
}
