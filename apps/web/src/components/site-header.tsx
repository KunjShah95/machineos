"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { List, X } from "@phosphor-icons/react";
import { ButtonLink, Logo } from "./ui";

const links = [
  { href: "/platform", label: "Platform" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
  { href: "/login", label: "Sign in" },
];

export function SiteHeader() {
  const path = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path; // navigating closes the menu

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-cloth/95 backdrop-blur-sm">
      <div className="shell flex h-18 items-center justify-between">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined} className="py-2 font-medium decoration-thread decoration-2 underline-offset-8 hover:underline aria-[current=page]:underline">
              {l.label}
            </Link>
          ))}
          <ButtonLink href="/pilot" className="min-h-11! px-5!">Book a pilot</ButtonLink>
        </nav>
        <button
          type="button"
          className="grid size-11 place-items-center md:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpenOn(open ? null : path)}
        >
          {open ? <X size={26} /> : <List size={26} />}
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="shell flex flex-col gap-1 border-t border-line bg-cloth pt-3 pb-6 md:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="py-3 text-xl font-semibold">{l.label}</Link>
          ))}
          <ButtonLink href="/pilot" className="mt-3">Book a pilot</ButtonLink>
        </nav>
      )}
    </header>
  );
}
