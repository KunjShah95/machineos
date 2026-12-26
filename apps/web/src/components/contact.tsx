import { Phone, WhatsappLogo } from "@phosphor-icons/react/dist/ssr";
import { contact } from "@/lib/contact";

/** Call and WhatsApp links for the public pages. Takes its text colour from where it sits. */
export function ContactLinks({ className = "" }: { className?: string }) {
  const link = "inline-flex min-h-11 items-center gap-2 font-semibold underline decoration-2 underline-offset-4";
  return (
    <p className={`flex flex-wrap gap-x-7 gap-y-1 ${className}`}>
      <a href={contact.call} className={link}><Phone size={22} aria-hidden="true" />Call {contact.shown}</a>
      <a href={contact.whatsapp} target="_blank" rel="noreferrer" className={link}><WhatsappLogo size={22} aria-hidden="true" />WhatsApp us</a>
    </p>
  );
}
