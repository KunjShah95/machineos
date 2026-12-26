/** PDFs of quotations, invoices, receipts and vouchers, sending them on WhatsApp, and report downloads. */
import { z } from "zod";
import { only, seesCustomer, seesQuote, type User } from "./access.ts";
import { logo, books, company, findQuote, invoiceCols, marketing, markSent } from "./business.ts";
import type { Tx } from "./db.ts";
import { deliver, WINDOW_MS } from "./deliver.ts";
import { type Ctx, type Handler, must, read } from "./http.ts";
import { byHsn, longDay, paperPdf, reportPdf, slipPdf, type Buyer, type Seller } from "./pdf.ts";
import { reportCsv, reportXlsx, type Report } from "./report.ts";
import { HttpError } from "./security.ts";
import { uploadMedia } from "./whatsapp.ts";
import { termLines } from "../lib/po.ts";
import { rupees, states, type Line, type Mode } from "../lib/money.ts";

type Made = { number: string; pdf: () => Promise<Buffer>; customer?: string };
const upiNow = async (tx: Tx) => ((await tx`select upi from business`)[0]?.upi ?? "") as string;

/** Finds the document if this person may see it, and says how to draw it. */
const letter = async (tx: Tx): Promise<Seller> => ({ ...(await company(tx) as Seller), logo: await logo(tx) });
const papers: Record<string, (tx: Tx, user: User, id: string) => Promise<Made>> = {
  quotes: async (tx, user, id) => {
    only(user, "admin", "sales", "accounts");
    const q = await findQuote(tx, user, id);
    if (q.blocked) throw new HttpError(409, "This price is below the lowest margin. An admin must approve it first.");
    const seller = await letter(tx);
    const [buyer] = await tx<Buyer[]>`select name, company, address, city, phone, gstin, state_code from customers where id = ${q.customer_id}`;
    return { number: q.number, customer: q.customer_id, pdf: () => paperPdf({ title: "Quotation", number: q.number, dates: [["Date", q.created_at], ["Valid until", q.valid_until]], seller, buyer, lines: q.lines, mode: q.export ? "export" : null, gst: q.gst, total: q.total, notes: [...termLines(q.terms), q.notes].filter(Boolean).join("\n") }) };
  },
  invoices: async (tx, user, id) => {
    only(user, "admin", "accounts");
    const i = must((await tx`select ${invoiceCols(tx)} from invoices i join customers c on c.id = i.customer_id where i.id = ${id}`)[0], "invoice");
    const upi = await upiNow(tx), mark = await logo(tx);
    return { number: i.number, customer: i.customer_id, pdf: () => paperPdf({
      title: i.mode === "export" ? "Export invoice" : i.gst ? "Tax invoice" : "Invoice", number: i.number, dates: [["Date", i.issued_on], ["Due", i.due_on]],
      seller: { ...i.seller, upi, logo: mark }, buyer: i.buyer, lines: i.lines, mode: i.mode, gst: i.gst, total: i.total, paid: i.cancelled_at ? 0 : i.paid, stamp: i.cancelled_at ? "Cancelled" : "", pay: !i.cancelled_at,
    }) };
  },
  payments: async (tx, user, id) => {
    only(user, "admin", "accounts");
    const p = must((await tx`select p.number, p.amount::float8, p.paid_on::text, p.method, p.note, p.voided_at, q.number as quote, q.total::float8, q.customer_id, c.name, c.company,
        (select i.number from invoices i where i.quote_id = q.id and i.cancelled_at is null) as invoice,
        (select coalesce(sum(x.amount), 0)::float8 from payments x where x.quote_id = q.id and x.voided_at is null and (x.paid_on, x.number) <= (p.paid_on, p.number)) as paid
      from payments p join quotes q on q.id = p.quote_id join customers c on c.id = q.customer_id where p.id = ${id}`)[0], "payment");
    const seller = await letter(tx);
    return { number: p.number, customer: p.customer_id, pdf: () => slipPdf({ title: "Payment receipt", number: p.number, date: p.paid_on, seller, amount: p.amount, stamp: p.voided_at ? "Cancelled" : "", rows: [
      ["Received from", p.company ? `${p.company}, ${p.name}` : p.name], ["Paid by", p.method], ["Reference", p.note], ["For", p.invoice ? `Invoice ${p.invoice}` : `Order ${p.quote}`],
      ["Order total", rupees(p.total)], ...(p.voided_at ? [] : [["Received so far", rupees(p.paid)], ["Still to pay", rupees(p.total - p.paid)]] as [string, string][]),
    ] }) };
  },
  bills: async (tx, user, id) => {
    only(user, "admin", "accounts");
    const b = must((await tx`select number, payee, category, bill_no, amount::float8, gst::float8, billed_on::text, due_on::text, paid_on::text, paid_by, paid_ref from bills where id = ${id}`)[0], "bill");
    const seller = await letter(tx);
    return { number: b.number, pdf: () => slipPdf({ title: "Expense voucher", number: b.number, date: b.billed_on, seller, amount: b.amount, rows: [
      ["Paid to", b.payee], ["Type", b.category], ["Supplier's bill number", b.bill_no], ["Before GST", rupees(b.amount - b.gst)], ["GST", rupees(b.gst)],
      ["Pay by", b.due_on ? longDay(b.due_on) : ""], ["Status", b.paid_on ? `Paid on ${longDay(b.paid_on)}` : "Not paid yet"], ["Paid by", b.paid_by], ["Reference", b.paid_ref],
    ] }) };
  },
};
const fileName = (number: string) => `${number.replaceAll("/", "-")}.pdf`;
const download = (data: Buffer, mime: string, name: string, inline = false) => new Response(new Uint8Array(data), { headers: {
  "Content-Type": mime, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
} });

const show = (kind: string): Handler => async ({ id, user, db }) => {
  const made = await db((tx) => papers[kind](tx, user, id));
  return download(await made.pdf(), "application/pdf", fileName(made.number), true);
};
const sendIn = z.object({
  text: z.string().trim().max(1024).default(""),
  template: z.object({ name: z.string().regex(/^[a-z0-9_]{1,512}$/), language: z.string().max(15), body: z.string().max(4096), params: z.array(z.string().trim().min(1).max(1024)).max(20) }).optional(),
});
/** Accounts can't open customer chats, but can send the documents it makes. So the document decides access here. */
const send = (kind: string): Handler => async (c: Ctx) => {
  const { text, template } = await read(c.request, sendIn);
  const made = await c.db((tx) => papers[kind](tx, c.user, c.id));
  const file = { data: await made.pdf(), mime: "application/pdf", name: fileName(made.number) };
  const caption = template ? template.body.replace(/\{\{(\d+)\}\}/g, (hole, n) => template.params[n - 1] ?? hole) : text;
  const sent = await deliver({ ...c, id: made.customer! }, template ? "template" : "document", caption, !template, async (wa) => {
    const document = { id: await uploadMedia(wa.phoneNumberId, wa.token, file), filename: file.name };
    if (!template) return { type: "document", document: { ...document, ...(caption && { caption }) } };
    return { type: "template", template: { name: template.name, language: { code: template.language }, components: [
      { type: "header", parameters: [{ type: "document", document }] },
      ...(template.params.length ? [{ type: "body", parameters: template.params.map((p) => ({ type: "text", text: p })) }] : []),
    ] } };
  }, file, (tx) => tx`true`);
  if (kind === "quotes") await c.db((tx) => markSent(tx, c.id));
  return sent;
};

const text = (label: string, w = 10) => ({ label, kind: "text" as const, w });
const money = (label: string, w = 10) => ({ label, kind: "money" as const, w });
const count = (label: string, w = 7) => ({ label, kind: "count" as const, w });

async function gstReport({ user, db, query }: Ctx): Promise<Report> {
  only(user, "admin", "accounts");
  return db(async (tx) => {
    const b = await books(tx, query);
    const live = b.invoices.filter((i) => !i.cancelled_at) as unknown as { lines: Line[]; mode: Mode }[];
    const month = new Date(`${b.month}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    return {
      title: "GST report", company: (await company(tx)).legal_name || user.company, file: `gst-${b.month}`,
      about: `${month}. A working summary, not a GST return. Your accountant decides which GST on bills can be claimed.`,
      parts: [
        { name: "Summary", cols: [text("", 30), money("Amount (₹)", 14)], rows: [["Sales before GST", b.sales], ["CGST on sales", b.cgst], ["SGST on sales", b.sgst], ["IGST on sales", b.igst], ["GST on bills", b.input], ["Difference", b.cgst + b.sgst + b.igst - b.input]] },
        { name: "Sales invoices", cols: [text("Invoice", 19), text("Date", 11), text("Customer", 18), text("GSTIN", 17), text("State", 11), money("Before GST", 12), money("CGST"), money("SGST"), money("IGST"), money("Total", 12), text("Status", 10)],
          rows: b.invoices.map((i) => { const on = i.cancelled_at ? 0 : 1, half = i.mode === "intra" ? (i.gst / 2) * on : 0; return [i.number, i.issued_on, i.buyer.company || i.buyer.name, i.buyer.gstin, i.mode === "export" ? "Export" : states[i.buyer.state_code] ?? "", i.taxable * on, half, half, i.mode === "inter" ? i.gst * on : 0, i.total * on, on ? "" : "Cancelled"]; }) },
        { name: "Sales by HSN", cols: [text("HSN"), count("GST %"), count("Qty"), money("Before GST"), money("CGST"), money("SGST"), money("IGST")], rows: byHsn(live).map((h) => [h.hsn || "Not given", h.rate, h.qty, h.taxable, h.half, h.half, h.igst]) },
        { name: "Bills", cols: [text("Voucher", 16), text("Date"), text("Paid to", 16), text("Type", 14), text("Bill number"), money("Before GST"), money("GST"), money("Total")], rows: b.bills.map((x) => [x.number, x.billed_on, x.payee, x.category, x.bill_no, x.amount - x.gst, x.gst, x.amount]) },
      ],
    };
  });
}
async function marketingReport({ user, db }: Ctx): Promise<Report> {
  only(user, "admin", "marketing");
  return db(async (tx) => {
    const m = await marketing(tx, 100_000);
    const people = (name: string, key: keyof typeof m.groups) => ({ name, cols: [text("Name"), text("Company")], rows: m.groups[key].map((p) => [p.name, p.company]) });
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return {
      title: "Marketing report", company: (await company(tx)).legal_name || user.company, file: `marketing-${day}`, about: `All customers and orders up to ${longDay(day)}.`,
      parts: [
        { name: "Where orders come from", cols: [text("Source", 14), count("Customers"), count("Won"), money("Accepted orders (₹)", 14), money("Spent (₹)", 12)], rows: m.sources.map((s) => [s.source || "Not recorded", s.people ?? 0, s.won ?? 0, s.orders, s.spent]) },
        { name: "Why orders were lost", cols: [text("Reason", 30), count("Orders")], rows: m.lost.map((l) => [l.reason, l.n]) },
        people("Quoted, never ordered", "quoted"), people("No message in 60 days", "quiet"), people("Bought before", "buyers"), people("Source missing", "unknown"),
      ],
    };
  });
}
const formats: Record<string, [string, (r: Report) => Buffer | Promise<Buffer>]> = {
  pdf: ["application/pdf", reportPdf], csv: ["text/csv; charset=utf-8", reportCsv],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", reportXlsx],
};
const report = (make: (c: Ctx) => Promise<Report>, format: string): Handler => async (c) => {
  const r = await make(c), [mime, write] = formats[format];
  return download(await write(r), mime, `${r.file}.${format}`);
};

export const documentRoutes: Record<string, Handler> = {
  ...Object.fromEntries(Object.keys(papers).map((k) => [`GET ${k}/:id/pdf`, show(k)])),
  ...Object.fromEntries(["quotes", "invoices", "payments"].map((k) => [`POST ${k}/:id/send`, send(k)])),
  "GET accounts/pdf": report(gstReport, "pdf"),
  "GET accounts/xlsx": report(gstReport, "xlsx"),
  ...Object.fromEntries(Object.keys(formats).map((f) => [`GET marketing/${f}`, report(marketingReport, f)])),
  /** What can be sent to this customer now, for the picker in the chat and the send dialog. */
  "GET customers/:id/documents": ({ id, user, db }) => {
    only(user, "admin", "sales", "accounts");
    return db(async (tx) => {
      const [c] = await tx`select c.name, c.phone is not null or c.wa_user_id is not null as reachable, c.last_inbound_at from customers c where c.id = ${id}
        and ${user.role === "accounts" ? tx`exists (select 1 from quotes q where q.customer_id = c.id and ${seesQuote(tx, user)})` : seesCustomer(tx, user)}`;
      const { name, reachable, last_inbound_at } = must(c, "customer");
      const quotes = await tx`select 'quotes' as kind, q.id, q.number, q.total::float8 as amount, q.created_at as at from quotes q join customers c on c.id = q.customer_id
        where q.customer_id = ${id} and q.status <> 'lost' and not (q.needs_approval and q.approved_by is null) and ${seesQuote(tx, user)} order by q.created_at desc limit 20`;
      const books = user.role === "sales" || !user.parts.includes("money") ? [] : [
        ...await tx`select 'invoices' as kind, id, number, total::float8 as amount, issued_on::text as at from invoices where customer_id = ${id} and cancelled_at is null order by issued_on desc limit 20`,
        ...await tx`select 'payments' as kind, p.id, p.number, p.amount::float8, p.paid_on::text as at from payments p join quotes q on q.id = p.quote_id where q.customer_id = ${id} and p.voided_at is null order by p.paid_on desc limit 20`,
      ];
      return { name, reachable, open: +last_inbound_at > Date.now() - WINDOW_MS, documents: [...books, ...quotes] };
    });
  },
};
