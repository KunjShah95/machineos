import type { Metadata } from "next";
import { ContactLinks } from "@/components/contact";
import { PilotForm } from "@/components/pilot-form";

export const metadata: Metadata = {
  title: "Book a pilot",
  description: "Tell us what you build and how you quote today. We'll run one of your real quotations and POs through MachineOS.",
};

export default function PilotPage() {
  return (
    <section className="shell grid gap-14 py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-24 lg:py-24">
      <div>
        <h1 className="type-hero max-w-[10ch]">Tell us what you build</h1>
        <p className="mt-6 max-w-[42ch] text-xl text-ink-soft">For the first call, keep one recent quotation and the purchase order that followed it nearby. Hide the prices if you like.</p>
        <p className="mt-8 text-ink-soft">Prefer to talk? Call or WhatsApp us for details, or to buy at our sales price.</p>
        <ContactLinks className="mt-1 text-thread" />
      </div>
      <PilotForm />
    </section>
  );
}
