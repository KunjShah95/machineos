import type { Metadata } from "next";
import { Board } from "@/components/crm/board";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Tasks" };

export default function Route() {
  return <Page><Board /></Page>;
}
