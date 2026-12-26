import Image from "next/image";
import { ContactLinks } from "./contact";
import { ButtonLink } from "./ui";

export function Closing() {
  return (
    <section className="relative isolate overflow-hidden bg-ink text-white">
      <Image src="/img/stitching-line.jpg" alt="" fill sizes="100vw" className="-z-10 object-cover object-[50%_30%] saturate-[0.4]" />
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-ink via-ink/85 to-ink/25" />
      <div className="shell py-28 lg:py-40">
        <h2 className="type-title max-w-[17ch]">Bring us one real quotation and the PO that came back</h2>
        <p className="mt-5 max-w-[46ch] text-xl text-white/85">We&apos;ll run the pair through MachineOS with you and show every line that changed.</p>
        <ButtonLink href="/pilot" className="mt-9">Book a pilot</ButtonLink>
        <ContactLinks className="mt-6" />
      </div>
    </section>
  );
}
