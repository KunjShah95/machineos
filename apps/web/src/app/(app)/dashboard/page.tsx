import type { Metadata } from "next";
import { Today } from "@/components/crm/today";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Today" };

export default function Route() {
  return <Page><Today /></Page>;
}
