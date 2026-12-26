import type { Metadata } from "next";
import { Team } from "@/components/crm/team";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Team" };

export default function Route() {
  return <Page><Team /></Page>;
}
