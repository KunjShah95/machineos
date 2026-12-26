# MachineOS — Build Plan

> **Changed on 26 December 2026:** everything is built in one Next.js app, not FastAPI. Read `core/*.py` below as TypeScript modules in `apps/web/src`, and see the note at the top of `ARCHITECTURE.md`. Goals and test requirements still apply.

**Timeline:** 16 weeks (8 phases × 2 weeks), ~20–25 hours/week solo effort ≈ 340–400 hours.
**Companion document:** `ARCHITECTURE.md`.
**Scope strategy:** build the multi-tenant core first, then layers that produce a compelling demo, then operational depth. Each phase ends with something showable.

> **Data is the critical path, not AI.** Catalogue digitization, price-book rules, and machine-to-part compatibility records will take longer than expected. Start collecting real Gabbar data in Week 1, in parallel with coding. Never block a phase on perfect data — seed fictional records clearly labelled `DEMO DATA`.

---

## Phase map

| Phase | Weeks | Deliverable | Primary risk |
|---|---|---|---|
| 0 | 0 (3 days) | Repo, environment, verified catalogue seed | Unverified product data |
| 1 | 1–2 | Product catalogue + deterministic quotation engine | Pricing rule ambiguity |
| 2 | 3–4 | AI inquiry extraction + product matching + AI Sales Engineer | Hallucinated specs/prices |
| 3 | 5–6 | CRM, quotation versioning, approvals, follow-ups, PDFs | Workflow sprawl |
| 4 | 7–8 | PO verification + **first demo build** | OCR quality on real POs |
| 5 | 9–10 | Digital Machine Passport + installed-base register | Serial number discipline |
| 6 | 11–12 | Spare parts catalogue, compatibility, visual retrieval v1 | Missing labelled part images |
| 7 | 13–14 | Service ticket management + engineer mobile view | Field photo/document handling |
| 8 | 15–16 | Evaluation, security pass, deployment, pilot handover | Data migration & handover |

**Commercial checkpoints:**
- **End of Week 8** — personalized, working demo ready to show Gabbar (before the first meeting).
- **End of Week 16** — paid pilot offer ready: ₹25,000 implementation + ₹4,000/month, scoped to up to 30 machine models.

---

## Phase 0 — Foundation (3 days)

**Tasks**
1. Initialize monorepo: `docker-compose.yml` (Postgres+pgvector, Redis, MinIO, API, Web), FastAPI app with Alembic, Next.js app with Tailwind + shadcn/ui.
2. Set up RLS helper (`set_tenant_context`), base ORM models with `tenant_id`, and auth (login, JWT, role claims).
3. Verify Gabbar's public product catalogue from their official website: model codes, applications, specs, images, manuals. Record source URL + retrieval date for each fact.
4. Create `seed/gabbar_catalogue.json` (public data) and `seed/fictional_demo.json` (clearly fictional company names, prices, POs, serial numbers).

**Acceptance criteria**
- `docker compose up` boots all services cleanly on a fresh machine.
- Login works with seeded `admin@gabbar.demo` and a second tenant user; cross-tenant queries return 0 rows even with a hand-written SQL query lacking the app filter (RLS verified).
- Every seeded product has a source citation or `UNVERIFIED` flag.

---

## Phase 1 — Product Catalogue & Quotation Engine (Weeks 1–2)

**Tasks**
1. CRUD for products, configuration options (motor, stand, attachments), spare parts, price books, extra charges, tax rules.
2. Import/export catalogue via CSV and JSON so Gabbar can bulk-upload Excel sheets.
3. `core/quotation.py`: deterministic price resolution, configuration deltas, discounts, GST / export zero-rating, packaging/freight/installation charges, margin guard, immutable calculation snapshot.
4. Quotation web screen: line-item builder with live totals and margin indicator (hidden from non-admin roles).
5. Branded PDF template (domestic + export), with `DEMO` watermark when demo pricing is active.

**Acceptance criteria**
- 100% unit-test coverage on `quotation.py`, including: customer-specific price priority, multi-currency, GST vs export, dealer discount, and margin-block rejection.
- Changing a price book afterwards does **not** change an already-issued quotation's totals.
- A quotation for 5 × `ST 6001 SUF` with motor, stand, spares, installation, and 18% GST generates a correct PDF in < 3 s.

---

## Phase 2 — AI Inquiry Understanding & Product Matching (Weeks 3–4)

**Tasks**
1. LLM provider adapter with prompt versioning, token/cost logging (`ai_runs`), and per-tenant daily budget cap.
2. Inquiry intake: paste text, upload PDF/image, CSV import; OCR pipeline with source-span tracking.
3. Structured extraction to JSON schema: company, contact, quantity, bag type, stitching requirement, desired delivery, country, missing specs.
4. `core/matching.py`: rule-based shortlist + LLM explanation with product/spec citations; generates clarification questions when required specs are absent.
5. RAG foundation: chunk + embed approved documents into `doc_chunks`, hybrid search (pgvector + tsvector), citation enforcement.
6. **AI Sales Engineer** (`/api/ai/ask`) with the first 6 read-only tools from the architecture's registry.

**Acceptance criteria**
- Extraction accuracy ≥ 90% on 20 crafted inquiry samples (including one Gujarati/Hinglish WhatsApp-style message).
- Every product recommendation cites the exact spec source; zero invented model codes or prices across the eval set.
- Missing-spec example ("5 industrial sewing machines for FIBC") produces a shortlist **plus** specific clarifying questions, not a fake quote.
- The 50-question RAG eval set passes ≥ 85% citation accuracy.

---

## Phase 3 — CRM, Revisions, Approvals & Follow-ups (Weeks 5–6)

**Tasks**
1. Customer & contact management, communication log, assigned owner, domestic/export/dealer segmentation.
2. Quotation lifecycle state machine: `draft → pending_approval → approved → sent → accepted/rejected/expired`, with revision chains (`parent_id`, `revision`).
3. Role-based approval flow with comment, override audit, and margin escalation to `admin`.
4. Follow-up scheduler: due dates, auto-drafted follow-up emails in the salesperson's tone, one-click send/copy.
5. Dashboard overview: pipeline value, quotations awaiting response > 7 days, conversion rate, expiring quotes.
6. Dealer portal (read-only catalogue + dealer-specific price book + own quotes/orders) — minimal version.

**Acceptance criteria**
- Sales user cannot approve their own quotation above the discount cap; admin can with a recorded reason.
- Revision history shows what changed between v1 and v2 (line items, price, terms) with who changed it.
- "Show all quotations awaiting customer responses for > 7 days" works via both UI filter and AI Sales Engineer.
- Every state transition appears in `audit_log`.

---

## Phase 4 — Purchase Order Verification & First Demo (Weeks 7–8)

**Tasks**
1. PO upload (PDF/image/text) → OCR → structured extraction with source spans → confidence flags.
2. `core/po_diff.py`: canonical field diff with `matched` / `review` / `block` severity, producing the annotated comparison table.
3. Review screen: side-by-side quotation vs PO, highlighted discrepancies, human "Approve to order" action.
4. Export workspace minimum: proforma invoice draft, multi-currency quote template, basic export document checklist.
5. **Demo hardening:** fictional but realistic Gabbar-branded dataset (30 machines, 15 customers, 8 quotations, 3 POs with deliberate mismatches, 12 machines with QR passports after Phase 5 if pulled forward).
6. 5-minute demo script covering: WhatsApp-style inquiry → AI shortlist → quotation PDF → PO mismatch detection.

**Acceptance criteria**
- The illustrative PO from the brief (5 machines matched; advance 50%→30%, delivery 45→30 days, installation excluded→included, warranty 12→18 months) yields exactly 1 `matched` and 4 `review` rows.
- PO with wrong quantity or model produces `block` and cannot be auto-accepted.
- Demo runs end-to-end with no manual backend steps, no API keys visible, and seeded data resettable with one command.

**Gate:** record a 3–5 minute screen capture. This is the asset to attach to the WhatsApp pitch before requesting the meeting.

---

## Phase 5 — Digital Machine Passport & Installed Base (Weeks 9–10)

**Tasks**
1. Machine register: serial number, model, customer, installation date, warranty window, location, QR generation.
2. Bulk import of historical machines from CSV (critical for real onboarding).
3. Public `/p/{token}` passport page: specs, warranty status, manuals, training links, compatible spare parts, service history, service-request form.
4. QR label PDF sheet (print-ready stickers for nameplates).
5. Manufacturer analytics: installed machines by customer, geography map, warranty expiry alerts, repeat-purchase candidates.

**Acceptance criteria**
- QR scan opens the correct machine profile on a phone over HTTPS; no login required; no pricing exposed.
- Warranty expiry query returns the exact list of machines expiring in the next 30 days via UI and AI Sales Engineer.
- Service request submitted from the public page creates a ticket linked to the right machine and customer.
- Public endpoint passes rate-limit and authorization tests (cannot read another tenant's machine by changing an ID).

---

## Phase 6 — Spare Parts Intelligence (Weeks 11–12)

**Tasks**
1. Spare parts catalogue import, exploded diagram upload with clickable part hotspots (manual annotation tool).
2. `part_compatibility` mapping UI with engineer verification flag.
3. Search: part number, name, specification, and machine-model filter; previous order history and one-click repeat order.
4. Visual retrieval v1: image embeddings over **verified catalogue photos**, top-5 similar parts with confidence; low-confidence → engineer review queue.
5. Spare parts quotation generation using the same deterministic quotation engine.

**Acceptance criteria**
- Given a machine model, the UI lists only compatible parts and clearly marks alternatives.
- Visual search returns correct candidate in top-3 for ≥ 70% of a 30-image test set (held-out catalogue photos, not customer photos).
- Confidence below threshold never auto-creates an order; it creates a review task with the uploaded photo attached.

---

## Phase 7 — After-Sales Service Management (Weeks 13–14)

**Tasks**
1. Service ticket intake (from passport, phone/WhatsApp paste, or admin), with priority, photos/videos, warranty check, previous complaints on the same machine.
2. AI case summary: retrieves approved manuals + historical tickets, drafts a structured problem summary for the engineer (no diagnosis beyond approved documents).
3. Engineer view (mobile-friendly): assigned tickets, customer location, machine history, visit scheduling, parts used, before/after photos, digital customer acknowledgement, service report PDF.
4. Management analytics: open complaints, average resolution time, repeated issues by model, engineer workload, warranty cost, frequently replaced parts.

**Acceptance criteria**
- Ticket created from a passport QR includes model, serial, customer, and warranty status automatically.
- Case summary cites the manual section it drew from and flags "not in approved documentation" when appropriate.
- Service report PDF is generated and archived against the machine's passport history.

---

## Phase 8 — Evaluation, Hardening & Pilot Deployment (Weeks 15–16)

**Tasks**
1. Full test suite: unit (core engines), API integration, multi-tenant isolation, RAG eval set, and one browser E2E flow per module.
2. Security pass: RLS audit, role-permission matrix, file upload checks, prompt-injection test suite, secrets scan, rate limits, cost caps.
3. Performance check against non-functional targets in `ARCHITECTURE.md`; fix slow queries with `EXPLAIN ANALYZE`.
4. Production deployment via Docker Compose + Caddy (HTTPS) on one VPS; automated nightly backups + one tested restore.
5. Pilot handover pack: 1-page user guide per role, CSV import templates, data-digitization checklist for Gabbar, admin runbook.
6. Commercial pack: scoped pilot SOW (₹25,000 implementation + ₹4,000/month, up to 30 models), expansion pricing, and the 15 discovery questions from the brief as a meeting form.

**Acceptance criteria**
- All core-engine tests pass; no cross-tenant data access in any endpoint tested.
- Fresh install + seed + demo flow completes in < 20 minutes from a clean VPS.
- Restore from backup verified on a separate machine.
- Cost dashboard shows actual AI spend per tenant and per quotation.

---

## Week 1 day-by-day (to remove startup friction)

| Day | Focus |
|---|---|
| Mon | Scaffold repo, `docker compose up`, Postgres + pgvector + RLS smoke test |
| Tue | FastAPI health/auth + Alembic migrations + `tenants`/`users`/`audit_log` |
| Wed | Verify Gabbar's official website; write `gabbar_catalogue.json` with citations |
| Thu | `products`, `product_config_options`, `price_books` models + CSV import |
| Fri | `core/quotation.py` first version + unit tests; Next.js catalogue screen shell |

---

## Effort and cost estimate (pilot)

| Item | Estimate |
|---|---|
| Engineering effort | ~360 hours over 16 weeks |
| VPS + storage + backups | ₹2,500–4,000/month |
| LLM API (pilot volume, ~50 quotes/month) | ₹500–2,000/month |
| Domain + email sending | ₹500–1,000/month |
| **Monthly run cost** | **≈ ₹3,500–7,000** vs ₹4,000/month pilot fee |

**Commercial reality check:** at ₹4,000/month the pilot is deliberately a design-partner price, not a profitable run rate. The margin appears at the integrated-platform tier (₹15,000–30,000/month) or when one shared deployment serves several manufacturers. Keep per-tenant infra cost below ₹1,500 so the multi-tenant model works. External API usage, heavy data digitization, and ERP integrations must be billed separately in the SOW.

---

## Top risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Real catalogue/price data unavailable or messy | Blocks credibility of demo | Seed fictional demo data clearly labelled; build CSV import and verification flags early; start data collection in Week 1 |
| AI invents specs or prices | Destroys trust with a machinery manufacturer | Deterministic pricing core, citation requirement, margin guard, human approval gate, 50-question eval suite |
| Poor OCR on WhatsApp photos / scanned POs | Broken extraction | Source-span display + confidence scores + human correction UI; never auto-accept |
| Scope creep across 6+ modules | Misses 16-week deadline | Freeze Phase 1–4 as the demo; treat Passport/Spares/Service/Exports/Dealer as post-demo extensions if time runs short |
| Multi-tenant data leak | Fatal for SaaS | RLS on every table + explicit `tenant_id` filters + integration test suite dedicated to isolation |
| WhatsApp/IndiaMART API access restricted | Intake story stalls | Start with paste/email/CSV; connectors are pluggable adapters behind one `InquirySource` interface |
| Pilot fee doesn't cover infrastructure | Unsustainable pricing | Shared single VPS, per-tenant token caps, digitization and integrations billed one-time |

---

## Immediate next action

Run **Phase 0, days 1–3**, and verify the actual Gabbar Engineering catalogue from their official site before seeding any model numbers. Everything else depends on that data being accurate.
