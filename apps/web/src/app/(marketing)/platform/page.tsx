import type { Metadata } from "next";
import { Closing } from "@/components/closing";
import { Seam } from "@/components/seam";

export const metadata: Metadata = {
  title: "Platform",
  description: "Inquiries, quotations, purchase orders, machine passports, spare parts and service, all on one record per job.",
};

const modules = [
  { id: "inquiries", name: "Inquiries", claim: "Every message becomes a list of requirements", body: "Paste a WhatsApp message, upload a PDF or import a CSV. MachineOS extracts quantity, application, delivery and country, then suggests machines from your catalogue with the spec sheet it relied on.", points: ["Reads English, Hindi, Hinglish and Gujarati", "Writes the questions for missing specs", "Names the source for each suggestion"] },
  { id: "quotations", name: "Quotations", claim: "Price books decide the price", body: "Customer price first, then dealer, then region, then your standard list. Issued quotations keep their own copy of the numbers, so next month's price change leaves them alone.", points: ["Domestic GST and zero-rated export", "Margin floor with owner override", "Revisions that show what changed", "Follow-up reminders with a draft message"] },
  { id: "orders", name: "Purchase orders", claim: "Read against the quote, line by line", body: "Wrong quantity or model blocks the order. A changed advance, delivery date, warranty or scope goes to a person. Each value links back to where it sits in the PO.", points: ["PDF, photo or pasted text", "Side-by-side review screen", "Proforma invoice drafts for export"] },
  { id: "passport", name: "Machine passport", claim: "A page for every machine you ship", body: "Scan the nameplate and the machine opens on a phone with no login: model, serial, installation date, warranty, manuals, training videos and service history.", points: ["Print-ready QR label sheets", "CSV import for machines already sold", "Warranty expiry list for your sales team"] },
  { id: "parts", name: "Spare parts", claim: "Only the parts that fit that machine", body: "Pick a model or serial number and see its compatible parts, with alternatives marked. Compatibility is confirmed by your engineer, and repeat orders take one click.", points: ["Search by part number, name or model", "Exploded diagrams with clickable parts", "Quotes from the same price books"] },
  { id: "service", name: "Service", claim: "The engineer arrives knowing the machine", body: "A complaint raised from the QR already carries the model, serial, customer and warranty status. The engineer gets past visits and the relevant manual pages on a phone.", points: ["Parts used, photos and customer sign-off", "Service report PDF saved to the machine", "Repeat faults grouped by model"] },
];

export default function PlatformPage() {
  return (
    <>
      <section className="shell pt-20 pb-16 lg:pt-24">
        <h1 className="type-hero max-w-[15ch]">Six jobs your office does. One record.</h1>
        <p className="mt-6 max-w-[52ch] text-xl text-ink-soft">Start with quotations and add the rest when you&apos;re ready. Each part reads from the same customer, machine and price data.</p>
      </section>
      <Seam />
      <div className="shell grid gap-14 py-16 lg:grid-cols-[13rem_1fr] lg:gap-20 lg:py-24">
        <nav aria-label="Modules" className="top-28 hidden self-start lg:sticky lg:block">
          <ul className="space-y-1">
            {modules.map((m) => (
              <li key={m.id}><a href={`#${m.id}`} className="block py-1.5 text-lg font-medium text-ink-soft hover:text-thread">{m.name}</a></li>
            ))}
          </ul>
        </nav>
        <div className="space-y-20 lg:space-y-28">
          {modules.map((m) => (
            <section key={m.id} id={m.id}>
              <h2 className="type-sub text-thread">{m.name}</h2>
              <p className="type-title mt-2 max-w-[18ch]">{m.claim}</p>
              <p className="mt-5 max-w-[58ch] text-ink-soft">{m.body}</p>
              <ul className="mt-7 flex flex-wrap gap-2.5">
                {m.points.map((p) => (
                  <li key={p} className="rounded-label border border-dashed border-thread/60 bg-paper px-4 py-2 font-medium">{p}</li>
                ))}
              </ul>
            </section>
          ))}
          <p className="max-w-[58ch] border-t border-line pt-8 text-ink-soft">
            Finding a spare part from a customer&apos;s photo is on our roadmap. It needs a verified photo library of your parts first, so we don&apos;t sell it as ready.
          </p>
        </div>
      </div>
      <Closing />
    </>
  );
}
