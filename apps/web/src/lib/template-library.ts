/**
 * Ready-made WhatsApp messages, and how a template is put together for Meta.
 * Hindi and Gujarati drafted by Claude: have a native speaker read them before sending them to Meta.
 */
import type { Lang } from "./reminders.ts";

export type Category = "UTILITY" | "MARKETING";
export type Media = "IMAGE" | "DOCUMENT";
export type Ready = { name: string; label: string; category: Category; media?: Media; examples: string[]; body: Record<Lang, string> };
const who = "Meera Patel", us = "Sahyog Stitching";

/** In every one, {{1}} is the customer and {{2}} is your company. */
export const library: Ready[] = [
  { name: "order_confirmed", label: "Order confirmed", category: "UTILITY", examples: [who, us, "Double needle machine", "25 Jan 2027"], body: {
    en: "Hello {{1}}, this is {{2}}. Your order for {{3}} is confirmed. We expect to dispatch it on {{4}}. Reply here if you have any questions.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। {{3}} का आपका ऑर्डर पक्का हो गया है। हम इसे {{4}} को भेजने की उम्मीद करते हैं। कोई सवाल हो तो यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. {{3}} નો તમારો ઓર્ડર પાકો થઈ ગયો છે. અમે તેને {{4}} ના રોજ મોકલવાની આશા રાખીએ છીએ. કોઈ પ્રશ્ન હોય તો અહીં જવાબ આપો." } },
  { name: "payment_received", label: "Payment received", category: "UTILITY", examples: [who, us, "₹1,00,000", "INV/26-27/0001"], body: {
    en: "Hello {{1}}, this is {{2}}. We have received your payment of {{3}} for {{4}}. Thank you.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। {{4}} के लिए आपका {{3}} का भुगतान मिल गया है। धन्यवाद।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. {{4}} માટે તમારી {{3}} ની ચુકવણી મળી ગઈ છે. આભાર." } },
  { name: "order_dispatched", label: "Order dispatched", category: "UTILITY", examples: [who, us, "Double needle machine", "ABC Transport, LR 4821"], body: {
    en: "Hello {{1}}, this is {{2}}. Your {{3}} has been dispatched. Transport details: {{4}}. Please tell us here when it reaches you.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। आपका सामान {{3}} भेज दिया गया है। ट्रांसपोर्ट की जानकारी: {{4}}। मिलने पर कृपया यहाँ बताएँ।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. તમારો સામાન {{3}} મોકલી દીધો છે. ટ્રાન્સપોર્ટની માહિતી: {{4}}. મળે ત્યારે કૃપા કરીને અહીં જણાવો." } },
  { name: "engineer_visit", label: "Engineer visit", category: "UTILITY", examples: [who, us, "Kiran Joshi", "25 Jan 2027, 11 am"], body: {
    en: "Hello {{1}}, this is {{2}}. Our engineer {{3}} will visit you on {{4}}. If this time does not suit you, please reply here.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। हमारे इंजीनियर {{3}} आपके यहाँ {{4}} को आएँगे। यह समय ठीक न हो, तो कृपया यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. અમારા એન્જિનિયર {{3}} તમારે ત્યાં {{4}} ના રોજ આવશે. આ સમય અનુકૂળ ન હોય, તો કૃપા કરીને અહીં જવાબ આપો." } },
  { name: "service_done", label: "Service finished", category: "UTILITY", examples: [who, us, "Double needle machine", "25 Jan 2027"], body: {
    en: "Hello {{1}}, this is {{2}}. The service work on your {{3}} was finished on {{4}}. If anything is still not right, please reply here.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। आपकी मशीन {{3}} की सर्विस {{4}} को पूरी हो गई। अब भी कोई दिक्कत हो, तो कृपया यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. તમારા મશીન {{3}} ની સર્વિસ {{4}} ના રોજ પૂરી થઈ. હજી કોઈ તકલીફ હોય, તો કૃપા કરીને અહીં જવાબ આપો." } },
  { name: "document_needed", label: "Document needed", category: "UTILITY", examples: [who, us, "GST certificate", "INV/26-27/0001"], body: {
    en: "Hello {{1}}, this is {{2}}. We need your {{3}} to complete the work on {{4}}. Please send a photo or PDF here.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। {{4}} का काम पूरा करने के लिए हमें आपका {{3}} चाहिए। कृपया फ़ोटो या PDF यहाँ भेजें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. {{4}} નું કામ પૂરું કરવા અમને તમારું {{3}} જોઈએ છે. કૃપા કરીને ફોટો કે PDF અહીં મોકલો." } },
  { name: "document_attached", label: "Document attached", category: "UTILITY", media: "DOCUMENT", examples: [who, us, "invoice INV/26-27/0001"], body: {
    en: "Hello {{1}}, this is {{2}}. Please find {{3}} attached. Reply here if anything needs correcting.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। {{3}} साथ में भेजा है। कुछ सुधारना हो तो यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. {{3}} સાથે મોકલ્યું છે. કંઈ સુધારવાનું હોય તો અહીં જવાબ આપો." } },
  { name: "new_machine", label: "New machine", category: "MARKETING", media: "IMAGE", examples: [who, us, "Double needle machine"], body: {
    en: "Hello {{1}}, this is {{2}}. We have a new machine: {{3}}. Reply here if you would like the details and the price.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। हमारे पास नई मशीन आई है: {{3}}। जानकारी और भाव चाहिए, तो यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. અમારી પાસે નવું મશીન આવ્યું છે: {{3}}. માહિતી અને ભાવ જોઈએ, તો અહીં જવાબ આપો." } },
  { name: "festival_greeting", label: "Festival greeting", category: "MARKETING", media: "IMAGE", examples: [who, us, "Diwali"], body: {
    en: "Hello {{1}}, everyone at {{2}} wishes you and your family a happy {{3}}. Thank you for working with us.",
    hi: "नमस्ते {{1}}, {{2}} के सभी लोगों की ओर से आपको और आपके परिवार को {{3}} की शुभकामनाएँ। हमारे साथ काम करने के लिए धन्यवाद।",
    gu: "નમસ્તે {{1}}, {{2}} ના સૌ તરફથી તમને અને તમારા પરિવારને {{3}} ની શુભેચ્છાઓ. અમારી સાથે કામ કરવા બદલ આભાર." } },
  { name: "exhibition_invite", label: "Exhibition invitation", category: "MARKETING", examples: [who, us, "ITME Mumbai, Hall 3, Stall 12", "25 Jan 2027"], body: {
    en: "Hello {{1}}, {{2}} invites you to visit us at {{3}} on {{4}}. Reply here and we will keep time for you.",
    hi: "नमस्ते {{1}}, {{2}} आपको {{3}} में {{4}} को आने का निमंत्रण देता है। यहाँ जवाब दें, हम आपके लिए समय रखेंगे।",
    gu: "નમસ્તે {{1}}, {{2}} તમને {{3}} માં {{4}} ના રોજ આવવા આમંત્રણ આપે છે. અહીં જવાબ આપો, અમે તમારા માટે સમય રાખીશું." } },
  { name: "price_list", label: "New price list", category: "MARKETING", media: "DOCUMENT", examples: [who, us, "25 Jan 2027"], body: {
    en: "Hello {{1}}, this is {{2}}. Our new price list is attached. The prices apply from {{3}}. Reply here for a quotation.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। हमारी नई भाव सूची साथ में है। ये भाव {{3}} से लागू हैं। कोटेशन के लिए यहाँ जवाब दें।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. અમારી નવી ભાવ યાદી સાથે છે. આ ભાવ {{3}} થી લાગુ છે. ક્વોટેશન માટે અહીં જવાબ આપો." } },
  { name: "spare_parts", label: "Spare parts reminder", category: "MARKETING", examples: [who, us, "Double needle machine"], body: {
    en: "Hello {{1}}, this is {{2}}. Do you need spare parts for your {{3}}? Reply with the part name or a photo and we will send the price.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। क्या आपको अपनी मशीन {{3}} के लिए स्पेयर पार्ट चाहिए? पार्ट का नाम या फ़ोटो भेजें, हम भाव भेज देंगे।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. તમારા મશીન {{3}} માટે સ્પેર પાર્ટ જોઈએ છે? પાર્ટનું નામ કે ફોટો મોકલો, અમે ભાવ મોકલીશું." } },
  { name: "ask_review", label: "Ask for a review", category: "MARKETING", examples: [who, us, "Double needle machine"], body: {
    en: "Hello {{1}}, this is {{2}}. How is your {{3}} working? Please share your experience with us here. It helps us improve.",
    hi: "नमस्ते {{1}}, यह {{2}} की ओर से है। आपकी मशीन {{3}} कैसी चल रही है? कृपया अपना अनुभव यहाँ बताएँ। इससे हमें सुधार करने में मदद मिलती है।",
    gu: "નમસ્તે {{1}}, આ {{2}} તરફથી છે. તમારું મશીન {{3}} કેવું ચાલે છે? કૃપા કરીને તમારો અનુભવ અહીં જણાવો. તેનાથી અમને સુધારો કરવામાં મદદ મળે છે." } },
];

/** Meta moves an update that promotes something to marketing, which can cost more. Only a hint: Meta decides. */
export const soundsLikeOffer = (body: string) => /\b(offer|discount|sale|free|festival|new (machine|product|model)|price list|limited time|\d+ ?% off)\b|ऑफ़?र(?!्ड)|छूट|मुफ़्त|ઓફર|છૂટ|મફત/i.test(body);

export type Draft = { category: Category; body: string; examples: string[]; footer: string; media: Media | null; site: { label: string; url: string } | null; call: { label: string; phone: string } | null };
export type Component = {
  type: string; format?: string; text?: string; example?: { header_handle?: string[]; body_text?: string[][] };
  buttons?: { type: string; text: string; url?: string; phone_number?: string }[];
};

/** The parts of a template in the order Meta wants. Reply buttons must stay together, so the stop button goes last. */
export const compose = (d: Draft, stop: string, handle?: string): Component[] => {
  const buttons = [
    ...(d.site ? [{ type: "URL", text: d.site.label, url: d.site.url }] : []),
    ...(d.call ? [{ type: "PHONE_NUMBER", text: d.call.label, phone_number: d.call.phone }] : []),
    ...(d.category === "MARKETING" ? [{ type: "QUICK_REPLY", text: stop }] : []),
  ];
  return [
    ...(d.media && handle ? [{ type: "HEADER", format: d.media, example: { header_handle: [handle] } }] : []),
    { type: "BODY", text: d.body, ...(d.examples.length && { example: { body_text: [d.examples] } }) },
    ...(d.footer ? [{ type: "FOOTER", text: d.footer }] : []),
    ...(buttons.length ? [{ type: "BUTTONS", buttons }] : []),
  ];
};
/** The other way round, so a rejected template can be opened again in the editor. */
export function reopen(category: string, parts: Component[] = []): Draft {
  const part = (type: string) => parts.find((p) => p.type === type);
  const button = (type: string) => part("BUTTONS")?.buttons?.find((b) => b.type === type);
  const site = button("URL"), call = button("PHONE_NUMBER"), format = part("HEADER")?.format;
  return {
    category: category === "MARKETING" ? "MARKETING" : "UTILITY", body: part("BODY")?.text ?? "", examples: part("BODY")?.example?.body_text?.[0] ?? [],
    footer: part("FOOTER")?.text ?? "", media: format === "IMAGE" || format === "DOCUMENT" ? format : null,
    site: site ? { label: site.text, url: site.url ?? "" } : null, call: call ? { label: call.text, phone: call.phone_number ?? "" } : null,
  };
}
