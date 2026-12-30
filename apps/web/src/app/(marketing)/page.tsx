import Image from "next/image";
import QRCode from "qrcode";
import { Closing } from "@/components/closing";
import { Faq } from "@/components/faq";
import { Hero } from "@/components/home/hero";
import { InquiryReader } from "@/components/home/inquiry-reader";
import { Nameplate } from "@/components/home/nameplate";
import { PoCheck } from "@/components/home/po-check";
import { QuoteDesk } from "@/components/home/quote-desk";
import { System } from "@/components/home/system";
import { Seam } from "@/components/seam";
import { ButtonLink } from "@/components/ui";
import { pilot } from "@/lib/pilot";

const duties = [
  { who: "AI reads", what: "Messages, PDFs and scanned orders. It pulls out the details, shows where each one came from, and writes a draft." },
  { who: "Rules calculate", what: "Price, discount, GST, margin and every PO comparison. The same inputs give the same answer each time." },
  { who: "People approve", what: "Quotations, overrides and orders. The record keeps the name, the time and the reason." },
];

export default async function HomePage() {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const qr = await QRCode.toString(`${site}/platform#passport`, {
    type: "svg", margin: 0, color: { dark: "#0e1726", light: "#0000" },
  });

  return (
    <>
      <Hero />
      <Seam />
      <System />
      <InquiryReader />
      <QuoteDesk />
      <PoCheck />
      <Seam />

      <section className="shell grid items-center gap-y-12 py-24 lg:grid-cols-12 lg:py-32">
        <div className="relative aspect-[4/5] overflow-hidden rounded-label max-lg:max-h-[26rem] max-lg:w-full lg:col-span-5 lg:row-start-1">
          <Image src="/img/machine-head.jpg" alt="Head of an industrial post-bed sewing machine, threaded and ready to run" fill sizes="(min-width: 1024px) 40vw, 100vw" className="object-cover saturate-[0.55]" />
        </div>
        <div className="lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:pl-14">
          <h2 className="type-title max-w-[16ch]">Two years later, the machine still knows its own history</h2>
          <p className="mt-5 max-w-[52ch] text-ink-soft">
            Each machine leaves with a QR on its nameplate. The customer scans it to see the warranty, manuals and compatible parts, or to ask for service. Prices never appear there.
          </p>
          <div className="mt-10 max-w-xl lg:-ml-32">
            <Nameplate qr={<div role="img" aria-label="QR code that opens the machine passport section of this site" className="[&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />} />
          </div>
        </div>
      </section>

      <section className="bg-cloth-deep">
        <div className="shell py-24 lg:py-32">
          <h2 className="sr-only">Who does what in MachineOS</h2>
          <dl className="space-y-12 lg:space-y-14">
            {duties.map((d) => (
              <div key={d.who} className="grid gap-x-10 gap-y-3 lg:grid-cols-[1.5fr_1fr] lg:items-center">
                <dt className="text-[clamp(2.7rem,7.4vw,6.75rem)] whitespace-nowrap leading-[0.95] font-bold tracking-[-0.04em]">{d.who}</dt>
                <dd className="max-w-[40ch] text-ink-soft">{d.what}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="shell pt-24 lg:pt-32">
        <div className="label-shadow relative rounded-label bg-thread p-8 text-white sm:p-14">
          <h2 className="type-title max-w-[20ch]">Start with up to {pilot.models} machine models</h2>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-10">
            <dl className="type-data flex flex-wrap gap-x-14 gap-y-6">
              <div className="flex flex-col-reverse"><dt>once, for setup</dt><dd className="text-6xl leading-none font-semibold">{pilot.setup}</dd></div>
              <div className="flex flex-col-reverse"><dt>a month after that</dt><dd className="text-6xl leading-none font-semibold">{pilot.monthly}</dd></div>
            </dl>
            <ButtonLink href="/pricing" tone="paper">See what&apos;s included</ButtonLink>
          </div>
        </div>
      </section>

      <Faq />
      <Closing />
    </>
  );
}
