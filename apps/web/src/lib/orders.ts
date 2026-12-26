import type { Lang } from "./reminders.ts";

export const orderStages = ["confirmed", "material", "making", "testing", "ready", "dispatched", "installed"] as const;
export type OrderStage = (typeof orderStages)[number];
/** Also sent to customers, so these are written for them. */
export const stageNames: Record<OrderStage, Record<Lang, string>> = {
  confirmed: { en: "Order confirmed", hi: "ऑर्डर पक्का हुआ", gu: "ઓર્ડર પાકો થયો" },
  material: { en: "Getting material", hi: "सामान मँगाया जा रहा है", gu: "માલ મંગાવી રહ્યા છીએ" },
  making: { en: "In production", hi: "बन रहा है", gu: "બની રહ્યું છે" },
  testing: { en: "Testing", hi: "जाँच हो रही है", gu: "ચકાસણી ચાલુ છે" },
  ready: { en: "Ready to dispatch", hi: "भेजने के लिए तैयार", gu: "મોકલવા માટે તૈયાર" },
  dispatched: { en: "Dispatched", hi: "भेज दिया गया", gu: "મોકલી દીધું" },
  installed: { en: "Installed", hi: "लगा दिया गया", gu: "ફીટ થઈ ગયું" },
};
export const isOpen = (stage: string) => stage !== "dispatched" && stage !== "installed";
const by: Record<Lang, string> = { en: "expected by {day}", hi: "{day} तक", gu: "{day} સુધીમાં" };
/** "In production, expected by 12 Jan 2027". The date is left out once it has gone. */
export const statusText = (o: { stage: OrderStage; promised_on: string | null; transporter?: string; lr_no?: string }, lang: Lang) => {
  const day = o.promised_on && isOpen(o.stage) && new Date(`${o.promised_on}T00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return [stageNames[o.stage][lang], day && by[lang].replace("{day}", day), o.stage === "dispatched" && [o.transporter, o.lr_no && `LR ${o.lr_no}`].filter(Boolean).join(", ")].filter(Boolean).join(", ");
};
