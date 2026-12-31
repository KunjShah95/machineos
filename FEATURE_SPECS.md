# MachineOS — Feature Specs (B2B, B2C, MSME, Platform)

> **Status: DRAFT for review.** 30 December 2026.
> Companion documents: `ARCHITECTURE.md` (system rules), `BUILD_PLAN.md` (history, phase map, and the ordered *What to build next* list this spec expands).
> **Everything below inherits the five architectural principles** — deterministic money logic, human approval before anything is sent or committed, multi-tenant `tenant_id` + RLS on every new table, retrieval-before-automation for AI, single-VPS cheap operation. No spec here may contradict them.

## How to read a spec

Each feature has:

- **For** — which customer type it serves: B2B (manufacturers/exporters/dealers), B2C/D2C (retail, marketplace sellers), MSME (any small business, vertical-agnostic), Platform (selling/running MachineOS itself).
- **Data** — new tables/columns; migrations continue the `apps/web/db/0NN_*.sql` sequence (next free number at writing: `020`).
- **Rules** — deterministic behaviour the code must enforce (unit-tested).
- **Touchpoints** — existing files/modules it extends (`src/server/routes.ts` is the API registry; `src/server/access.ts` gates roles; `src/lib/notices.ts` decides notifications).
- **Acceptance** — testable criteria. Status ladder: `DRAFT → APPROVED → IN PROGRESS → BUILT → VERIFIED IN PILOT`.

**Current inventory this builds on** (from `db/*.sql` and `apps/web/README.md`): customers/messages/tasks, products/quotes/invoices/payments/bills, credit notes, purchase-order check, orders + stages + tracking page, machines + QR passports, materials/stock_moves/recipes/supplier orders, factory jobs/steps/PINs, dispatches/challans, workers/attendance, team chat, automations + AI reading + WhatsApp webhook, owner/SaaS-billing tables (`owners`, `sales`, `errors`).

---

## 1. B2B features

### 1.1 IndiaMART & TradeIndia lead inbox — `B2B · DRAFT`

**For:** manufacturers getting leads from marketplaces; replaces "paste into WhatsApp".

**Data**
- `lead_sources` (`tenant_id`, `name` (`indiamart` | `tradeindia` | `website` | `email`), `config jsonb`, `active`).
- `leads` (`tenant_id`, `lead_source_id`, `external_id`, `raw jsonb`, `customer_id?` FK — created or linked after AI reading, `status` (`new` | `read` | `qualified` | `converted` | `junk`), `assigned_to?`).

**Rules**
- Webhook/poll ingestion is an adapter behind one interface (same pattern as `InquirySource` in the plan): raw payload stored verbatim before any AI reading — re-reading is always possible.
- `external_id` is unique per source per tenant; duplicate deliveries are no-ops (idempotent).
- A lead converts to a `customers` row only through the existing AI-read + human-confirm path; never auto-create a customer.
- Lead → customer conversion rate is reported by source (deterministic counting, no AI).

**Touchpoints:** new `src/server/leads.ts`; register routes in `routes.ts`; AI reading reuses `src/server/ai.ts` (same daily cap); inbox UI joins the Today screen via `notices.ts`.

**Acceptance**
- Replaying the same webhook payload 100× creates exactly one lead.
- A lead never appears in another tenant's list even with hand-written SQL (RLS test).
- Source-wise funnel (new → qualified → converted) matches raw counts in a seeded fixture.

### 1.2 Dealer portal — `B2B · DRAFT`

**For:** dealers booking orders and seeing *their* prices; extends the "minimal dealer portal" idea in BUILD_PLAN Phase 3.

**Data**
- `dealers` (`tenant_id`, `customer_id` FK, `code`, `credit_limit_paise`, `credit_used_paise` — maintained by rule engine, not UI).
- `dealer_price_book` — reuse the price-resolution order already specified: customer-specific → dealer-specific → region → tenant default. Add `dealer_id` resolution step to the existing resolver.
- `dealer_orders` → reuse `orders` with `booked_by_dealer_id` column added to `orders`.

**Rules**
- Dealer users see **only**: their price list, their quotations, their orders/tracking, their invoices/payables. Enforced in `access.ts` as a data scope, not by hiding buttons.
- A dealer's price is never visible to another tenant or to unauthenticated visitors; the public passport page stays price-free (existing rule).
- Order booking runs the same quotation/margin math as internal sales — a dealer cannot book below `min_margin` without an admin override recorded in `activity`.

**Touchpoints:** `access.ts` (new `dealer` scope), `sales.ts`/`orders.ts` (dealer booking path), price resolver, `src/app/(public)` only for login — everything else behind auth.

**Acceptance**
- Seeded dealer logs in and sees exactly their own quotations/orders; a hand-written API call with another customer's id returns 404/empty (isolation test).
- Booking at dealer price produces identical totals to an internal quote for the same lines (resolver unit test).
- `credit_used_paise` never exceeds `credit_limit_paise` without an admin override row in `activity`.

### 1.3 Supplier RFQ & side-by-side comparison — `B2B · DRAFT`

**For:** purchasing raw material/services; mirrors the PO-comparison UX already built for customers.

**Data**
- `rfqs` (`tenant_id`, `title`, `spec jsonb`, `due_at`, `status`).
- `rfq_suppliers` (`rfq_id`, `supplier_id` — from existing `supplier_orders` supplier list, `invited_at`, `responded_at`).
- `rfq_quotes` (`rfq_supplier_id`, `amount_paise`, `currency`, `lead_time_days`, `terms`, `doc_key?`, `parsed_fields jsonb`).

**Rules**
- Comparison table is deterministic: normalize to canonical fields, diff field-by-field with `matched | review | block` severity — reuse `src/server/po.ts` logic, don't write a second differ.
- AI may only *extract* a supplier's reply into `parsed_fields`; a person picks the winner. Awarding an RFQ creates a `supplier_orders` row through the normal path.
- Supplier replies are private to the tenant; suppliers never see each other's quotes (they don't log in at all in v1 — email/WhatsApp out, paste in).

**Acceptance**
- Seeded RFQ with three supplier replies (one missing lead time) yields the same severity table as a hand-written expectation.
- Winning a quote produces a supplier order whose amount equals the chosen `rfq_quotes.amount_paise` exactly.

### 1.4 Credit control & collections — `B2B · DRAFT`

**For:** any business selling on credit (MSME too — counted here because B2B feels it first).

**Data**
- New columns on `invoices`: `due_date`, `credit_days` (derived from customer terms), `paid_at?` (if not already present).
- `ageing_buckets` — computed, not stored: 0-30 / 31-60 / 61-90 / 90+ by `invoices.due_date` vs today, per customer.

**Rules**
- Ageing is a pure function over `invoices` + `payments` (unit-tested against a fixture ledger; money stays in integer paise).
- A customer over `dealers.credit_limit_paise` (or a new `customers.credit_limit_paise` for non-dealers) is **blocked at quote-approve time** with a visible reason; admin override records actor + reason in `activity`.
- Collection reminders ride the existing `automations`/`sendDue` machinery — same 8 AM–8 PM window, STOP respect, one-per-day cap. A payment link (spec 3.3) can be attached.

**Touchpoints:** `accounts.ts` (invoices/payments), `reminders.ts`, `today.ts` (a "collect today" list), `access.ts` (who may override).

**Acceptance**
- Ageing report matches a hand-computed fixture across partial payments, credit notes, and a future-dated invoice.
- Over-limit approval is refused for the `sales` role and allowed for `admin` with an `activity` row.
- A reminder for an overdue invoice never sends outside the permitted window or after STOP (existing `sendDue` limits apply unchanged).

### 1.5 Delivery-date promising — `B2B · DRAFT`

**For:** sales answering "when can you deliver?" honestly; listed in BUILD_PLAN §2.

**Data**
- No new tables. Derived from `orders` (`status`, `expected_dispatch`), `jobs` (open steps per order), `supplier_orders` (material ETA), `stock_moves` (shortage).

**Rules**
- `promiseDate(open_orders, stock, capacity) -> date` is a pure function: earliest date all dependencies are satisfiable; returns `unknown` (never a fake date) when a supplier order has no ETA.
- The suggested date is shown as a suggestion; only a person writes it into a quotation or order (`expected_dispatch`).
- Re-computation is event-driven (order/stage/stock change) and the result is cached on `orders.suggested_dispatch` for the UI.

**Acceptance**
- Fixture: order needing a short material with a supplier ETA 10 days out suggests ≥ that ETA; same fixture with stock on hand suggests the job-capacity date.
- Unit test proves the function never returns a date in the past.

### 1.6 Export papers & multi-currency — `B2B · DRAFT`

**For:** exporters (Gabbar's own segment).

**Data**
- `exchange_rates` (`tenant_id`, `currency`, `rate_bps`, `effective_on`, `source`) — daily rates entered or imported; quotes snapshot their rate.
- `export_docs` (`tenant_id`, `kind` (`packing_list` | `shipping_checklist` | `proforma`), `order_id`, `fields jsonb`, `doc_key`, `status` (`draft` | `reviewed`)).

**Rules**
- **No invented prices:** a quote in a foreign currency converts from the base price book using a *snapshotted* rate; changing the rate later never alters an issued quote (same immutability rule as the quotation snapshot).
- All export documents are `draft` until an authorized user marks `reviewed` — matching the existing "proformas are drafts" compliance rule (ARCHITECTURE §8).
- PDF must print Gujarati/Hindi correctly (existing PDF constraint applies to every new document type).

**Touchpoints:** `pdf.ts`, `orders.ts` (attach docs to an order), `terms.ts` (incoterms/payment terms vocabulary).

**Acceptance**
- Quote issued at rate R, rate changes next day → re-opening the quote shows original totals and original rate.
- Packing list generated from a dispatched order matches `dispatch_items` quantities exactly.

---

## 2. B2C / D2C features

### 2.1 Marketplace & channel sync — `B2C · DRAFT`

**For:** sellers on Shopify/Amazon/Flipkart wanting one stock count.

**Data**
- `channels` (`tenant_id`, `kind` (`shopify` | `amazon` | `flipkart` | `manual`), `config jsonb` (never store raw secrets — reuse `security.ts` encryption), `active`).
- `channel_orders` (`channel_id`, `external_id`, `raw jsonb`, `order_id?` → existing `orders`, `status`, `synced_at`).
- `channel_stock` (`channel_id`, `product_id`, `available`, `updated_at`) — projection of `stock_moves`.

**Rules**
- Inbound first (order import), outbound second (stock push) — BUILD_PLAN explicitly says paste-from-Excel exists now; the live link is the increment.
- `external_id` unique per channel: duplicate sync is a no-op; a channel order that maps to no product goes to a review queue, never silently ignored.
- **Never oversell:** stock is decremented once, at the same deterministic point the existing direct-sale path decrements it; channel pushes are eventually consistent and must not decrement again.
- Secrets in config are encrypted at rest with `security.ts`; tokens never appear in API responses or logs.

**Touchpoints:** `sales.ts` (existing direct-sale path), `stock.ts`, `routes.ts` (sync endpoints + webhook receiver), `notices.ts` (sync-failure alerts to admin).

**Acceptance**
- Importing the same marketplace export twice creates one set of orders.
- Selling the last unit on the storefront while a channel push is in flight leaves `available = 0`, never `-1` (concurrency test).
- Channel failure alerts appear on the Today screen for `admin` only.

### 2.2 COD confirmation & NDR handling — `B2C · DRAFT`

**For:** marketplace/WhatsApp orders shipped on cash-on-delivery; reduces RTOs.

**Data**
- New column on `orders`: `cod_amount_paise?`, `cod_confirmed_at?`.
- `ndr_attempts` (`order_id`, `attempt_at`, `outcome` (`confirmed` | `no_answer` | `refused` | `rescheduled`), `actor`).

**Rules**
- Confirmation rides the approved-WhatsApp-template path with the existing `sendDue` guardrails (window, caps, STOP, one-per-day) — no new messaging privileges.
- Customer replies are parsed by the **existing** AI-read path into a suggestion (`confirm | refuse | reschedule`); a person or an explicit auto-rule with a per-tenant switch acts on it. Default: human confirms.
- Refused/rescheduled orders surface on Today for the logistics role.

**Acceptance**
- A seeded COD order with a "yes" reply flips to confirmed only after the configured action (auto-rule on → confirmed with `actor='automation'`; off → pending task).
- No message ever leaves outside 8 AM–8 PM IST or after STOP (regression on `sendDue` tests).

### 2.3 Courier booking & tracking — `B2C · DRAFT`

**For:** anyone shipping parcels; reuses the order-stages + tracking page.

**Data**
- `shipments` (`tenant_id`, `order_id`, `courier` (`shiprocket` | `manual`), `awb`, `booked_at`, `status`, `status_events jsonb`, `label_key?`).

**Rules**
- Courier API calls are adapters behind one interface (pilot: manual AWB entry + tracking-link paste; live booking when a courier account exists).
- Status is a projection of courier webhooks/events — deterministic mapping table (`pending | picked | in_transit | out_for_delivery | delivered | ndr | returned`); unknown states map to `in_transit` + a review flag, never to `delivered`.
- Delivery flips the order's stage only when the courier says delivered (or a person confirms) — same human-in-the-loop rule as PO acceptance.

**Touchpoints:** `orders.ts` stages, existing tracking page, `routes.ts` courier webhook.

**Acceptance**
- Replayed courier webhook updates a shipment once (idempotent).
- Unknown courier status never marks an order delivered (table-driven test over every mapped state).

### 2.4 Returns with photo evidence — `B2C · DRAFT`

**For:** D2C reverse logistics; extends the credit notes already built.

**Data**
- `returns` (`tenant_id`, `order_id`, `customer_id`, `reason_code` (fixed enum: `damaged` | `wrong_item` | `not_as_described` | `size` | `courier_damage` | `other`), `photo_keys[]`, `status` (`requested` | `approved` | `received` | `refunded` | `rejected`), `credit_note_id?` → existing `credit_notes`).

**Rules**
- Refund = credit note through the existing deterministic path; reason code is mandatory (it powers the analytics below).
- Photo upload uses the existing file pipeline (MIME/magic-byte checks, private bucket).
- Monthly report: returns by reason × product × courier — plain SQL aggregation, no AI.

**Acceptance**
- A requested return cannot reach `refunded` without a linked credit note whose amount equals the returned lines' total.
- Returns report on a seeded month matches hand counts.

### 2.5 Batch number & expiry — `B2C · DRAFT` (also MSME)

**For:** food, pharma, cosmetics, any recallable goods.

**Data**
- `batches` (`tenant_id`, `product_id`, `batch_no`, `expiry_date`, `qty_initial`, `qty_left`).
- `stock_moves` gains `batch_id?`; FIFO issue order: earliest expiry first (configurable per tenant, default FEFO for expiring goods).

**Rules**
- A sale of an expiring batch is **blocked** within a configurable days-to-expiry threshold; admin override with reason in `activity`.
- Recall trace: given a batch, list every invoice/sale that consumed it (pure query; must be exact — unit-tested with split moves).
- `qty_left` is derived from moves; stored only as a cache that a reconciliation job verifies (same integrity stance as stock).

**Acceptance**
- Seeded FEFO fixture: sells consume earliest-expiry batches first; a partial move across two batches splits correctly.
- Recall query returns exactly the fixture's sales rows, including one split across two invoices.

### 2.6 Distributor schemes & claims — `B2C · DRAFT`

**For:** FMCG-style scheme/discount settlement with distributors — called out in BUILD_PLAN as the biggest dispute source.

**Data**
- `schemes` (`tenant_id`, `name`, `kind` (`slab_discount` | `combo` | `on_invoice` | `claim`), `window_from`, `window_to`, `rules jsonb`, `active`).
- `claims` (`tenant_id`, `scheme_id`, `dealer_id/customer_id`, `invoice_id?`, `amount_paise`, `evidence_keys[]`, `status` (`submitted` | `approved` | `rejected` | `settled`), `decided_by`, `decided_at`).

**Rules**
- Scheme eligibility is computed by a **pure function** over invoice lines inside the scheme window — same family as the quotation engine,100% unit tests; LLM never computes a payout.
- Payout settles as a credit note (existing path) or a `payments` row — never a free-text adjustment.
- Every approve/reject writes actor + reason to `activity`.

**Acceptance**
- Fixture scheme with slab rules: computed payout matches hand calculation for edge cases (boundary date, partial return, overlapping schemes — precedence rule documented and tested).
- No claim reaches `settled` without a linked credit note/payment row.

---

## 3. MSME horizontal features

### 3.1 Tally export — `MSME · DRAFT`

**For:** every Indian MSME on Tally; BUILD_PLAN §3 item 1.

**Data**
- No new tables. Read `invoices`, `payments`, `bills`, `credit_notes`, `counters`.

**Rules**
- Export = deterministic mapper → Tally XML (vouchers: sales, receipt, payment, credit note) **plus** a CSV mirror for audit; a JSON preview shows exactly what will be exported before download.
- Each exported batch records a `tally_exports` row (`tenant_id`, `from`, `to`, `format`, `row_count`, `file_key`, `exported_by`) so the same period is never double-marked; re-export is allowed but flagged.
- Money: paise → Tally's 2-decimal format with half-up rounding documented and unit-tested; GST split per invoice line, not per invoice.

**Touchpoints:** `accounts.ts`, `routes.ts` (`/api/exports/tally`), `pdf.ts`-style file writer.

**Acceptance**
- Golden-file test: seeded ledger → byte-identical XML on every run.
- Total of exported vouchers equals total of in-app invoices for the period (reconciliation assertion inside the test).

### 3.2 E-invoice (IRN) & e-way bill via GST provider — `MSME · DRAFT`

**For:** businesses above the turnover threshold — **check limits with the accountant before building** (already flagged in BUILD_PLAN).

**Data**
- `einvoice_requests` (`tenant_id`, `invoice_id`, `provider`, `request_json`, `irn?`, `ack_no?`, `status` (`queued` | `sent` | `ok` | `failed`), `error?`, `attempt`, `created_at`).

**Rules**
- IRN comes from the provider's API — the app never fabricates one. Failure keeps the invoice valid with a visible "IRN pending" badge; retry is manual or capped-automated (3 attempts), then a task on Today for accounts.
- Request/response bodies stored for audit (PII/redaction rules from ARCHITECTURE §8 apply).
- Provider adapter behind one interface (start with one; provider choice is a config, not code).

**Acceptance**
- Mock provider: happy path attaches IRN; failure path leaves invoice printable and raises an accounts task; no invoice is ever sent to a customer with a fake IRN.
- Replay of the same provider response updates the row once (idempotent).

### 3.3 Payment links on invoices & reminders — `MSME · DRAFT`

**For:** getting paid faster; BUILD_PLAN §3 item 3.

**Data**
- `payment_links` (`tenant_id`, `invoice_id`, `provider` (`razorpay` | `cashfree`), `external_id`, `url`, `amount_paise`, `expires_at`, `status`, `paid_at?`).

**Rules**
- Link amount = invoice balance (paise-exact); partial payments supported later, v1 = full balance only.
- Provider webhook marks paid — **never** the customer clicking back to the site alone (webhook signature verified with `security.ts` patterns).
- A payment received creates a `payments` row through the existing accounting path so Tally export and ageing stay consistent — one ledger, no side channel.
- Reminder messages may attach the link only via approved templates within `sendDue` limits.

**Acceptance**
- Signature-forged webhook is rejected (test).
- Paid webhook → `payments` row + invoice balance drop + ageing recompute, all asserted in one integration test; duplicate webhook = one payment row.

### 3.4 Bank statement matching — `MSME · DRAFT`

**Data**
- `bank_lines` (`tenant_id`, `account_ref`, `stmt_date`, `ref_raw`, `amount_paise`, `direction`, `matched_invoice_id?`, `match_confidence`, `confirmed_by?`).

**Rules**
- Import CSV → candidate matching by reference/amount/date window is a deterministic scorer; **a person confirms** every match (principle 2). Confirmed matches create `payments` rows.
- Unmatched lines stay visible as a worklist; never auto-write-off.

**Acceptance**
- Seeded statement fixture: suggested matches equal expected set with expected scores; confirming one creates exactly one `payments` row; the same line suggested twice cannot double-pay.

### 3.5 Website & email inquiry form → same inbox — `MSME · DRAFT`

**For:** lead capture for any business (pairs with 1.1; BUILD_PLAN §4).

**Data**
- Reuse `leads` (1.1) with `lead_source = 'website' | 'email'`.

**Rules**
- Public form: honeypot + rate limit + CAPTCHA-threshold escalation (same posture as the passport service form), fields validated with zod, spam quarantined not deleted.
- Inbound email via inbound route or forward-to-webhook; raw stored before AI reading (same as 1.1).
- Everything lands in the same inbox the WhatsApp leads use — one queue, one assignment model.

**Acceptance**
- Bot-submitted honeypot form creates no lead.
- 100 identical form posts in a minute → rate-limited, zero duplicate leads.

---

## 4. Platform features (selling & running MachineOS)

### 4.1 Self-tenant onboarding wizard — `Platform · DRAFT`

**For:** second, third, tenth manufacturer signing up with no code change (principle 3).

**Data**
- Reuse `tenants`, `counters`, `products` CSV import; add `onboarding_state jsonb` on `tenants` (checklist: profile → users → catalogue import → price book → first quote).

**Rules**
- Wizard is resumable; each step's completion is a deterministic check (e.g. "catalogue done" = ≥1 active product + ≥1 price row), not a checkbox.
- First quote in the wizard runs the real quotation engine against imported data — the wizard's proof is a printable quote, not a green tick.

**Acceptance**
- Cold signup → imported CSV catalogue → first quote PDF in under 15 minutes using seeded demo data, with zero SQL by hand.
- Abandoning at any step and returning restores exact state.

### 4.2 Plans, limits & usage metering — `Platform · DRAFT`

**For:** moving from the ₹4,000 design-partner price to real tiers (BUILD_PLAN commercial reality check).

**Data**
- Reuse `sales` (`tenant_id`, `amount`, `paid_until`) as the subscription record; add `plans` (`code`, `limits jsonb` — users, products, AI daily tokens, channels, seats) and `usage_daily` (`tenant_id`, `day`, `ai_tokens`, `ai_cost_paise`, `wa_messages`, `active_users`).

**Rules**
- Limits are enforced at the write path with a clear refusal message (never silent truncation); over-limit never blocks reading data already owned.
- `usage_daily` is rolled up by the existing job timer (`src/server/jobs.ts`), idempotent per (tenant, day).
- The owner dashboard (`owners`/`owner_log`) shows MRR-ish view: tenants, `paid_until` expiries in 30 days, AI cost per tenant vs price charged.

**Acceptance**
- Seeding a tenant at its user cap refuses the next invite with the documented error; admin upgrade applies instantly.
- Running the daily job twice produces identical `usage_daily` rows.

### 4.3 Quality & maintenance backlog — `Platform · ONGOING`

Not features but standing obligations; each has an owner and a cadence:

| Item | Cadence | Done when |
|---|---|---|
| RAG/eval question set (50–80 real Q&A) | on every prompt/model/index change | citation accuracy ≥ 85% (existing target) |
| Prompt-injection suite over inquiry/PO text | on every `ai.ts` change | zero tool calls that alter price/approval state |
| Cross-tenant isolation test sweep | on every new table | RLS test for each new `tenant_id` table |
| Backup restore drill | monthly | restore verified on a clean machine (existing rule) |
| `sendDue` compliance regression | on every messaging change | window/STOP/caps tests green |
| Dependency + Next.js upgrade review | monthly | `npm run build`, lint, typecheck, tests green; agent-rules block in `AGENTS.md` respected |
| Hindi/Gujarati string review | before pilot | native-speaker sign-off (strings are drafted, unchecked) |

---

## 5. Build order (recommended)

This respects BUILD_PLAN's *What to build next* sequencing — each step consumes data the previous step collects:

1. **Real-service hardening** (existing step 1): real WhatsApp number, real AI key against 20 real inquiries + 10 real POs, opening stock. *Blocks credibility of everything below.*
2. **Money in:** 3.3 Payment links → 3.1 Tally export → 3.4 Bank matching → 1.4 Credit control. (One ledger theme; each feeds the next's data.)
3. **Government:** 3.2 IRN/e-way — only after the accountant confirms thresholds.
4. **B2B intake:** 3.5 Website/email form → 1.1 IndiaMART/TradeIndia leads → 1.2 Dealer portal.
5. **Fulfilment depth:** 1.5 Delivery promising → 2.3 Courier → 2.2 COD/NDR → 2.4 Returns.
6. **Vertical extensions:** 2.5 Batch/expiry (if a food/pharma tenant appears) → 2.6 Schemes (if an FMCG distributor tenant appears) → 1.6 Export papers → 1.3 Supplier RFQ.
7. **Platform:** 4.1 Onboarding wizard (before the second tenant) → 4.2 Plans/metering (before the third).
8. **4.3** runs continuously from day one.

**Sequencing rules**
- A spec moves `APPROVED → IN PROGRESS` only when the previous step in the order is `BUILT`.
- Money-touching specs (1.4, 2.6, 3.3, 3.4) require their pure-function core to be unit-tested **before** any UI work — same standard as the quotation engine.
- Nothing in this file ships without the acceptance test for its section; a feature without its test stays `IN PROGRESS`.

---

## 6. Explicit non-goals (carried forward)

- AI that sends prices, accepts orders, settles claims, or books couriers without a person.
- Machine sensors/IoT — breakdown log first, decide later.
- Kubernetes, microservice splits, fine-tuning, multi-region — single VPS stays the operating model.
- Live marketplace *stock push* before inbound order import is proven (2.1 is deliberately ordered that way).
