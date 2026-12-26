import type { Metadata } from "next";
import { Quotes } from "@/components/business/quotes";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Quotations" };

export default function Route() {
  return <Page><Quotes /></Page>;
}
