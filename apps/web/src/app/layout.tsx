import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Gujarati, Anek_Latin } from "next/font/google";
import "./globals.css";

const anek = Anek_Latin({
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  variable: "--font-anek",
});
const anekGujarati = Anek_Gujarati({
  subsets: ["gujarati"],
  variable: "--font-anek-gujarati",
  preload: false,
});
const anekDevanagari = Anek_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-anek-devanagari",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "MachineOS | Quotes, POs and service for machinery makers",
    template: "%s | MachineOS",
  },
  description:
    "MachineOS keeps the inquiry, quotation, purchase order, machine and service history on one record, for companies that build industrial machines.",
  openGraph: { siteName: "MachineOS", type: "website", locale: "en_IN" },
};

export const viewport: Viewport = { themeColor: "#edf0f1", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${anek.variable} ${anekGujarati.variable} ${anekDevanagari.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans">{children}</body>
    </html>
  );
}
