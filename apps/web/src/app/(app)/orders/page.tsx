import type { Metadata } from "next";
import { Orders } from "@/components/business/orders";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Orders" };

export default function Route() {
  return <Page><Orders /></Page>;
}
