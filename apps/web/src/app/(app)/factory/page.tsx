import type { Metadata } from "next";
import { Factory } from "@/components/business/factory";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Factory" };

export default function Route() {
  return <Page><Factory /></Page>;
}
