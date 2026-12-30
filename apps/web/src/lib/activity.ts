/** What the activity log records: the sentence shown, and what the change was about. */
export type Subject = "customers" | "tasks" | "quotes" | "invoices" | "payments" | "bills" | "products" | "users" | "workers" | "chats" | "invites" | "orders" | "machines" | "materials" | "supplier_orders" | "jobs" | "dispatches" | "credit_notes";
export const activities: Record<string, readonly [label: string, subject?: Subject]> = {
  "POST auth/login": ["Signed in"], "POST auth/reset-password": ["Reset their password"], "POST auth/password": ["Changed their password"], "POST auth/invite/accept": ["Joined from an invite"],
  "POST auth/two-step/on": ["Turned on two-step login"], "POST auth/two-step/off": ["Turned off two-step login"], "POST auth/logout-others": ["Signed out their other devices"], "PATCH auth/me": ["Changed their name"],
  "POST team": ["Added a teammate", "users"], "PATCH team/:id": ["Changed a teammate", "users"], "POST team/invites": ["Invited a teammate", "invites"], "POST team/invites/:id": ["Sent an invite again", "invites"], "DELETE team/invites/:id": ["Cancelled an invite", "invites"],
  "POST customers": ["Added a customer", "customers"], "POST customers/import": ["Imported customers"], "PATCH customers/:id": ["Changed a customer", "customers"], "PATCH customers/:id/billing": ["Changed billing details", "customers"], "POST customers/:id/claim": ["Took over a customer", "customers"],
  "POST tasks": ["Added a task", "tasks"], "PATCH tasks/:id": ["Changed a task", "tasks"], "POST tasks/:id/move": ["Moved a task", "tasks"], "DELETE tasks/:id": ["Deleted a task", "tasks"], "DELETE files/:id": ["Deleted a file"],
  "POST products": ["Changed the price list"], "PATCH products/:id": ["Changed the price list", "products"],
  "POST quotes": ["Made a quotation", "quotes"], "PATCH quotes/:id": ["Changed a quotation", "quotes"], "POST quotes/:id/approve": ["Approved a price", "quotes"], "POST quotes/:id/status": ["Moved a quotation", "quotes"], "POST quotes/:id/send": ["Sent a quotation", "quotes"],
  "POST quotes/:id/invoice": ["Made an invoice", "quotes"], "POST invoices/:id/cancel": ["Cancelled an invoice", "invoices"], "POST invoices/:id/send": ["Sent an invoice", "invoices"],
  "POST quotes/:id/payments": ["Recorded a payment", "quotes"], "POST payments/:id/void": ["Cancelled a payment", "payments"], "POST payments/:id/send": ["Sent a receipt", "payments"],
  "POST bills": ["Added a bill", "bills"], "POST bills/:id/paid": ["Marked a bill as paid", "bills"], "POST accounts/close": ["Closed a month"],
  "PUT business": ["Changed company details"], "POST business/logo": ["Changed the logo"], "DELETE business/logo": ["Removed the logo"], "PUT business/series": ["Changed document numbers"],
  "PUT setup": ["Changed the parts in use"], "PUT setup/names": ["Changed stage names or extra fields"], "POST setup/sample": ["Added sample data"], "DELETE setup/sample": ["Removed sample data"],
  "PUT whatsapp": ["Changed the WhatsApp connection"], "POST whatsapp/templates": ["Made a message template"], "POST whatsapp/templates/fix": ["Fixed a message template"], "POST reminders/templates": ["Sent reminder templates for approval"], "POST reminders/:id/send": ["Sent a reminder"],
  "PUT automation": ["Changed automatic sending"], "PUT reminders/:id/automatic": ["Changed automatic reminders for a customer", "customers"],
  "PUT quotes/:id/po": ["Checked a purchase order", "quotes"], "DELETE quotes/:id/po": ["Removed a purchase order", "quotes"], "POST quotes/:id/po/accept": ["Accepted a purchase order", "quotes"],
  "PATCH orders/:id": ["Changed an order's date", "orders"], "POST orders/:id/stage": ["Moved an order", "orders"],
  "POST machines": ["Added a machine", "machines"], "POST machines/import": ["Imported machines"], "PATCH machines/:id": ["Changed a machine", "machines"], "POST machines/:id/serviced": ["Serviced a machine", "machines"],
  "POST stock/materials": ["Changed the material list"], "PATCH stock/materials/:id": ["Changed a material", "materials"], "POST stock/materials/:id/move": ["Changed stock", "materials"], "PUT stock/recipes/:id": ["Changed what a product uses", "products"],
  "POST stock/orders": ["Ordered from a supplier", "supplier_orders"], "POST stock/orders/:id/close": ["Closed a supplier order", "supplier_orders"],
  "POST stock/products/:id/count": ["Counted finished goods", "products"],
  "PATCH invoices/:id/transport": ["Added transport details", "invoices"], "POST invoices/:id/credits": ["Made a credit note", "invoices"], "POST credits/:id/refund": ["Paid a customer back", "credit_notes"], "POST credits/:id/cancel": ["Cancelled a credit note", "credit_notes"], "POST credits/:id/send": ["Sent a credit note", "credit_notes"],
  "POST quotes/:id/proforma/send": ["Sent a proforma invoice", "quotes"], "POST sales": ["Made a direct sale", "quotes"], "POST sales/import": ["Brought in orders"], "POST sales/:id/cancel": ["Cancelled a direct sale", "quotes"], "POST sales/:id/send": ["Sent an invoice", "quotes"],
  "POST orders/:id/jobs": ["Made job cards", "orders"], "POST jobs": ["Made job cards", "jobs"], "POST jobs/:id/step": ["Updated a job card", "jobs"], "POST jobs/:id/cancel": ["Cancelled a job card", "jobs"], "PUT jobs/steps": ["Changed factory steps"], "PUT jobs/steps/:id": ["Changed factory steps", "products"],
  "POST jobs/workers": ["Gave a worker a PIN", "workers"], "POST jobs/workers/:id/pin": ["Gave a worker a PIN", "workers"],
  "POST orders/:id/dispatches": ["Started loading", "orders"], "POST dispatches/:id/out": ["Sent a load", "dispatches"], "PATCH dispatches/:id": ["Changed a load", "dispatches"], "POST dispatches/:id/cancel": ["Cancelled a load", "dispatches"],
  "POST attendance": ["Marked attendance"], "POST attendance/rest": ["Marked attendance"], "POST attendance/workers": ["Added a worker", "workers"], "PATCH attendance/workers/:id": ["Changed a worker", "workers"],
  "POST support": ["Allowed support to look for 24 hours"], "DELETE support": ["Stopped support from looking"], "support/open": ["Opened the company to look"],
  "POST chats": ["Started a chat", "chats"], "PATCH chats/:id": ["Changed a group", "chats"], "POST chats/:id/members": ["Added people to a group", "chats"], "POST chats/:id/remove": ["Removed someone from a group", "chats"], "POST chats/:id/leave": ["Left a group", "chats"],
};
/** Not logged, because the message or file itself already shows who and when, or because nothing important changes. */
export const unlogged = [
  "POST customers/:id/messages", "POST customers/:id/files", "POST customers/:id/template", "POST customers/:id/template-file", "POST customers/:id/seen", "POST tasks/:id/files",
  "POST chats/:id/messages", "POST chats/:id/files", "POST chats/:id/seen", "POST notices/seen", "PUT notices/off",
  "POST customers/:id/inquiry", "POST quotes/:id/po/read", "POST assist/read", "POST quotes/:id/po/file",
  "POST dispatches/:id/scan", "POST dispatches/:id/items", "POST dispatches/:id/remove",
  "POST auth/two-step/start", "POST auth/confirm", "POST auth/verify",
];
export const fieldNames: Record<string, string> = {
  name: "Name", phone: "WhatsApp number", company: "Company", city: "City", email: "Email", notes: "Notes", stage: "Stage", owner_id: "Owner", role: "Role", active: "Active", status: "Status", title: "Title",
  body: "Details", priority: "Priority", due_on: "Due date", assignee_id: "Person", customer_id: "Customer", price: "Price", cost: "Cost", address: "Address", gstin: "GSTIN", source: "Source", amount: "Amount", method: "Paid by", two_step: "Two-step login", extra: "Extra fields",
};
/** Short values worth keeping. Everything else is logged by field name only. */
export const keptValues = ["stage", "role", "active", "status", "priority", "due_on", "amount", "method", "price", "two_step"];
export type Activity = { id: number; at: string; who: string; action: string; subject: string; details: { fields?: string[]; values?: Record<string, string | number | boolean | null> } };
