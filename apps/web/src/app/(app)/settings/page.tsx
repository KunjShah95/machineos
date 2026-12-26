import type { Metadata } from "next";
import { SettingsSections } from "@/components/crm/settings-sections";
import { Page } from "@/components/crm/page";

export const metadata: Metadata = { title: "Settings" };

export default function Route() {
  return <Page><SettingsSections /></Page>;
}
