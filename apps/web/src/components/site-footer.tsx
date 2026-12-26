import Link from "next/link";
import { ContactLinks } from "./contact";
import { Logo } from "./ui";

const groups = [
  { title: "Product", links: [["/platform", "Platform"], ["/pricing", "Pricing"], ["/security", "Security"]] },
  { title: "Account", links: [["/pilot", "Book a pilot"], ["/login", "Sign in"], ["/signup", "Create workspace"]] },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-cloth-deep">
      <div className="shell grid gap-10 py-14 sm:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-ink-soft">Sales, order and service records for companies that build industrial machines.</p>
          <ContactLinks className="mt-4" />
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <h2 className="font-semibold">{g.title}</h2>
            <ul className="mt-3 space-y-1">
              {g.links.map(([href, label]) => (
                <li key={href}><Link href={href} className="inline-block py-1 text-ink-soft hover:text-ink hover:underline">{label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="shell pb-8 text-base text-ink-soft">© MachineOS</div>
    </footer>
  );
}
