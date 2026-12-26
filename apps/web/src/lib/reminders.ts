/**
 * The WhatsApp templates this app sends for payments and quotations. Meta must approve each one in each language.
 * To change approved wording, raise the version in the name: Meta treats it as a new template.
 * Hindi and Gujarati drafted by Claude: have a native speaker approve them before sending them to Meta.
 */
import { rupees } from "./money.ts";

export type Lang = "en" | "hi" | "gu";
export type Kind = "payment_due" | "payment_late" | "quote_followup" | "quote_expiring" | "order_update";
export const langs: Record<Lang, string> = { en: "English", hi: "हिन्दी", gu: "ગુજરાતી" };

/** {{1}} customer, {{2}} your company, {{3}} document number, {{4}} amount (for orders: where it stands), {{5}} date */
export const templates: Record<Kind, { label: string; category: "UTILITY" | "MARKETING"; body: Record<Lang, string> }> = {
  payment_due: { label: "Payment due soon", category: "UTILITY", body: {
    en: "Hello {{1}}, this is a reminder from {{2}}. Invoice {{3}} has {{4}} left to pay, due on {{5}}. If you have already paid, please reply with the payment details. Thank you.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से याद दिलाने के लिए है। बिल {{3}} में {{4}} बाकी है, जिसकी तारीख {{5}} है। अगर भुगतान हो चुका है, तो कृपया उसकी जानकारी यहाँ भेजें। धन्यवाद।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી યાદ અપાવવા માટે છે. બિલ {{3}} માં {{4}} બાકી છે, જેની તારીખ {{5}} છે. જો ચુકવણી થઈ ગઈ હોય, તો તેની માહિતી અહીં મોકલો. આભાર.",
  } },
  payment_late: { label: "Payment late", category: "UTILITY", body: {
    en: "Hello {{1}}, this is {{2}}. For invoice {{3}}, {{4}} is still unpaid. It was due on {{5}}. Please tell us when we can expect the payment, or send the details if you have already paid. Thank you.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। बिल {{3}} में {{4}} अब भी बाकी है। इसकी तारीख {{5}} थी। कृपया बताएँ कि भुगतान कब तक होगा, या हो चुका हो तो उसकी जानकारी भेजें। धन्यवाद।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. બિલ {{3}} માં {{4}} હજી બાકી છે. તેની તારીખ {{5}} હતી. ચુકવણી ક્યારે થશે તે જણાવો, અથવા થઈ ગઈ હોય તો તેની માહિતી મોકલો. આભાર.",
  } },
  quote_followup: { label: "Quotation follow-up", category: "MARKETING", body: {
    en: "Hello {{1}}, this is {{2}}. We sent you quotation {{3}} for {{4}}, valid until {{5}}. Do you have any questions, or would you like any changes? Reply here and we will help.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। हमने आपको {{4}} का कोटेशन {{3}} भेजा था, जो {{5}} तक मान्य है। कोई सवाल हो या बदलाव चाहिए, तो यहाँ जवाब दें। हम मदद करेंगे।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. અમે તમને {{4}} નું ક્વોટેશન {{3}} મોકલ્યું હતું, જે {{5}} સુધી માન્ય છે. કોઈ પ્રશ્ન હોય કે ફેરફાર જોઈએ, તો અહીં જવાબ આપો. અમે મદદ કરીશું.",
  } },
  quote_expiring: { label: "Quotation ending soon", category: "MARKETING", body: {
    en: "Hello {{1}}, this is {{2}}. The price in quotation {{3}} for {{4}} is valid until {{5}}. Reply here if you want to go ahead or need more time.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। {{4}} के कोटेशन {{3}} का भाव {{5}} तक मान्य है। ऑर्डर करना हो या और समय चाहिए, तो यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. {{4}} ના ક્વોટેશન {{3}} નો ભાવ {{5}} સુધી માન્ય છે. ઓર્ડર આપવો હોય કે વધુ સમય જોઈએ, તો અહીં જવાબ આપો.",
  } },
  order_update: { label: "Order update", category: "UTILITY", body: {
    en: "Hello {{1}}, here is an update from {{2}} on your order {{3}}. Status: {{4}}. Updated on {{5}}. Reply here if you have a question.",
    hi: "नमस्ते {{1}}, {{2}} की ओर से आपके ऑर्डर {{3}} की जानकारी। स्थिति: {{4}}। तारीख: {{5}}। कोई सवाल हो तो यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, {{2}} તરફથી તમારા ઓર્ડર {{3}} ની માહિતી. સ્થિતિ: {{4}}. તારીખ: {{5}}. કોઈ પ્રશ્ન હોય તો અહીં જવાબ આપો.",
  } },
};
/** What the app may send by itself. Order updates go out when someone moves the order. */
export const autoKinds = ["payment_due", "payment_late", "quote_followup", "quote_expiring"] as const;
/** The button on quotation messages. Pressing it, or writing "stop", ends quotation follow-ups for that customer. */
export const stopLabel: Record<Lang, string> = { en: "Stop reminders", hi: "रिमाइंडर बंद करें", gu: "રિમાઇન્ડર બંધ કરો" };
/** The button on every offer a company writes itself. It means the same. */
export const stopOffers: Record<Lang, string> = { en: "Stop offers", hi: "ऑफ़र बंद करें", gu: "ઓફર બંધ કરો" };
export const stopWords = [...Object.values(stopLabel), ...Object.values(stopOffers), "stop"].map((s) => s.toLowerCase());

export const templateName = (kind: Kind) => `machineos_${kind}_v1`;
const sample = ["Meera Patel", "Sahyog Stitching", "INV/26-27/0001", "₹1,00,000", "25 Jan 2027"];
const orderSample = ["Meera Patel", "Sahyog Stitching", "QT/26-27/0001", "Ready to dispatch", "25 Jan 2027"];

/** What we ask Meta to approve. */
export const creation = (kind: Kind, language: Lang) => ({
  name: templateName(kind), language, category: templates[kind].category,
  components: [
    { type: "BODY", text: templates[kind].body[language], example: { body_text: [kind === "order_update" ? orderSample : sample] } },
    ...(templates[kind].category === "MARKETING" ? [{ type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: stopLabel[language] }] }] : []),
  ],
});

export type Facts = { name: string; seller: string; number: string; amount: number; date: string; status?: string };
/** Meta refuses values with line breaks, tabs or long gaps. */
export const values = (f: Facts, lang: Lang) => [
  f.name, f.seller, f.number, f.status ?? rupees(f.amount),
  new Date(`${f.date}T00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
].map((v) => v.replace(/\s+/g, " ").trim());
export const fill = (kind: Kind, lang: Lang, f: Facts) => {
  const v = values(f, lang);
  return templates[kind].body[lang].replace(/\{\{(\d)\}\}/g, (_, n) => v[n - 1]);
};

/** Highest blank in a template someone wrote. */
export const holes = (body: string) => Math.min(20, Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1])));
/** Catches what Meta would refuse, before it is sent. */
export function bodyProblem(body: string): string | null {
  const text = body.trim();
  const used = new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]));
  if (/[{}]/.test(text.replace(/\{\{\d+\}\}/g, ""))) return "A blank is broken. Remove it and add it again with the buttons.";
  if (used.size > 20 || [...used].some((n) => n < 1 || n > used.size)) return "Number the blanks 1, 2, 3 without gaps.";
  if (/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(text)) return "Put some words before the first blank and after the last one.";
  return null;
}
export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
