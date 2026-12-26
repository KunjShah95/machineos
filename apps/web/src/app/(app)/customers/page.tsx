import type { Metadata } from "next";
import { Customers } from "@/components/crm/customers";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Customers" };

export default function Route() {
  return <Page><Customers /></Page>;
}
