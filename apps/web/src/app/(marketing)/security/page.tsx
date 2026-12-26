import type { Metadata } from "next";
import { Closing } from "@/components/closing";
import { Seam } from "@/components/seam";

export const metadata: Metadata = {
  title: "Security",
  description: "How MachineOS separates each manufacturer's data, limits what AI can do, and records every approval.",
};

const groups = [
  { title: "Your prices stay yours", items: [
    ["Separate by company", "Every record carries its company's ID, and the database itself refuses to return another company's rows, even if the application has a bug."],
    ["Separate by role", "Salespeople see their own and unassigned customers. Service staff see only customers on their jobs. Admins see the whole company."],
    ["Safe public pages", "Machine passports use long random links, show no prices, and only include documents you have marked public."],
  ]},
  { title: "AI works inside a fence", items: [
    ["Limited tools", "The AI can only use a fixed list of actions, each checked against the permissions of the person asking."],
    ["Messages are treated as data", "If a customer's email contains instructions, they are read as text. They can't change a price, a role or an approval."],
    ["Sources or silence", "Answers cite your approved documents. When the answer isn't there, MachineOS says so."],
  ]},
  { title: "You can check what happened", items: [
    ["Approval history", "Every change to a quotation or order keeps who made it, when, and the values before and after."],
    ["Nightly backups", "Backups run each night and are kept for seven days, with a restore test every month."],
    ["Your data leaves with you", "Export your records as CSV or JSON whenever you want."],
  ]},
];

export default function SecurityPage() {
  return (
    <>
      <section className="shell pt-20 pb-16 lg:pt-24">
        <h1 className="type-hero max-w-[17ch]">Built so a competitor can&apos;t see your price list</h1>
        <p className="mt-6 max-w-[54ch] text-xl text-ink-soft">MachineOS is built to serve many manufacturers from one system. This is how each one is kept apart, and how AI is kept in check.</p>
      </section>
      <Seam />
      <div className="shell space-y-20 py-20 lg:space-y-28 lg:py-28">
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="type-title max-w-[18ch]">{g.title}</h2>
            <dl className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-[1.35fr_1fr]">
              {g.items.map(([k, v], i) => (
                <div key={k} className={i === 0 ? "bg-thread p-8 text-white md:row-span-2 md:p-10 rounded-label" : ""}>
                  <dt className="type-sub">{k}</dt>
                  <dd className={`mt-2 max-w-[46ch] ${i === 0 ? "text-xl text-white/90" : "text-ink-soft"}`}>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <Closing />
    </>
  );
}
