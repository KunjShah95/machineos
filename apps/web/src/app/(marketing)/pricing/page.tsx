import type { Metadata } from "next";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { ContactLinks } from "@/components/contact";
import { Faq } from "@/components/faq";
import { ButtonLink, StitchBorder } from "@/components/ui";
import { pilot } from "@/lib/pilot";

export const metadata: Metadata = {
  title: "Pricing",
  description: `Pilot pricing for machinery makers: ${pilot.setup} setup and ${pilot.monthly} a month, for up to ${pilot.models} machine models.`,
};

const included = [
  `Up to ${pilot.models} machine models in your catalogue`,
  "Quotations, revisions and approvals",
  "Inquiry reading and PO checks",
  "Machine passports with QR labels",
  "Spare parts and service tickets",
  "A one-page guide for each role in your team",
];
const extra = [
  ["Typing up paper catalogues", "Quoted after we see how many pages and models there are."],
  ["Tally or ERP integration", "Quoted per system. CSV and JSON exports are already part of the pilot."],
  ["Unusually heavy AI use", "Every workspace has a daily limit, so a bill can't run away. We agree any increase with you first."],
];

export default function PricingPage() {
  return (
    <>
      <section className="shell grid gap-14 pt-20 pb-24 lg:grid-cols-[1fr_1.1fr] lg:gap-20 lg:pt-24">
        <div>
          <h1 className="type-hero max-w-[11ch]">One pilot, one price</h1>
          <p className="mt-6 max-w-[42ch] text-xl text-ink-soft">
            We set it up with your catalogue and price list. After the pilot, the monthly price depends on your models and users, and we agree it in writing before anything changes.
          </p>
        </div>
        <div className="label-shadow relative rounded-label bg-paper p-9 sm:p-12">
          <StitchBorder inset={9} className="stroke-thread" />
          <h2 className="type-sub">Pilot</h2>
          <dl className="type-data mt-6 flex flex-wrap gap-x-12 gap-y-5">
            <div className="flex flex-col-reverse"><dt className="text-ink-soft">once, for setup</dt><dd className="text-5xl leading-none font-semibold">{pilot.setup}</dd></div>
            <div className="flex flex-col-reverse"><dt className="text-ink-soft">a month</dt><dd className="text-5xl leading-none font-semibold">{pilot.monthly}</dd></div>
          </dl>
          <ul className="mt-9 space-y-3">
            {included.map((x) => (
              <li key={x} className="flex gap-3"><Check size={22} weight="bold" aria-hidden="true" className="mt-1 shrink-0 text-thread" />{x}</li>
            ))}
          </ul>
          <ButtonLink href="/pilot" className="mt-10 w-full">Book a pilot</ButtonLink>
          <p className="mt-6 text-ink-soft">Call or WhatsApp us for more details, or to buy at our sales price.</p>
          <ContactLinks className="mt-1 text-thread" />
        </div>
      </section>
      <section className="bg-cloth-deep">
        <div className="shell py-20 lg:py-24">
          <h2 className="type-title max-w-[18ch]">What we charge for separately</h2>
          <dl className="mt-10 grid gap-10 md:grid-cols-[1.2fr_1fr_1fr]">
            {extra.map(([k, v]) => (
              <div key={k}><dt className="type-sub">{k}</dt><dd className="mt-2 max-w-[36ch] text-ink-soft">{v}</dd></div>
            ))}
          </dl>
        </div>
      </section>
      <Faq />
    </>
  );
}
