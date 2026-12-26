import type { Metadata } from "next";
import { Stock } from "@/components/business/stock";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Stock" };

export default function Route() {
  return <Page><Stock /></Page>;
}
