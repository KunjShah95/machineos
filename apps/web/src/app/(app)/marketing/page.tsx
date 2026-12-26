import type { Metadata } from "next";
import { Marketing } from "@/components/business/marketing";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Marketing" };

export default function Route() {
  return <Page><Marketing /></Page>;
}
