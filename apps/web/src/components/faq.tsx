import { Plus } from "@phosphor-icons/react/dist/ssr";
import { faqs } from "@/lib/pilot";

export function Faq() {
  return (
    <section className="shell py-24 lg:py-32">
      <h2 className="type-title">Questions owners ask first</h2>
      <div className="mt-10 max-w-4xl">
        {faqs.map((f) => (
          <details key={f.q} name="faq" className="group border-b border-line">
            <summary className="flex min-h-16 list-none items-center justify-between gap-6 py-4 text-xl font-semibold [&::-webkit-details-marker]:hidden">
              {f.q}
              <Plus size={22} aria-hidden="true" className="shrink-0 text-thread transition-transform duration-300 ease-feed group-open:rotate-45" />
            </summary>
            <p className="max-w-[62ch] pb-6 text-ink-soft">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
