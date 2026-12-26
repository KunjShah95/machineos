import { ButtonLink, Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="shell flex min-h-dvh flex-col items-start justify-center gap-7">
      <Logo />
      <h1 className="type-hero max-w-[14ch]">This page isn&apos;t on the job card</h1>
      <p className="max-w-[44ch] text-xl text-ink-soft">The link may be old, or the address may have a typing mistake.</p>
      <ButtonLink href="/">Go to the home page</ButtonLink>
    </main>
  );
}
