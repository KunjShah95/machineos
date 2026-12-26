import type { Metadata } from "next";
import { Setup } from "@/components/crm/setup";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Set up" };

export default function Route() {
  return <Page><Setup /></Page>;
}
