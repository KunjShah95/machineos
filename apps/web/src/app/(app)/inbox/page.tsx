import type { Metadata } from "next";
import { Inbox } from "@/components/crm/inbox";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Chats" };

export default function Route() {
  return <Page><Inbox /></Page>;
}
