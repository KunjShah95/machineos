import type { Metadata } from "next";
import { Page } from "@/components/crm/page";
import { Attendance } from "@/components/crm/attendance";

export const metadata: Metadata = { title: "Attendance" };

export default function Route() {
  return <Page><Attendance /></Page>;
}
