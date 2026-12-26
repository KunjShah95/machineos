import type { Metadata } from "next";
import { Money } from "@/components/business/money";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Money" };

export default function Route() {
  return <Page><Money /></Page>;
}
