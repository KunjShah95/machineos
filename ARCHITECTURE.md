# MachineOS — Architecture

> **Current state, 26 December 2026.** The product is one Next.js 16 app in `apps/web`: pages, API route handlers and the WhatsApp webhook, with PostgreSQL 18. There is no Python or FastAPI service. Where the diagram, file names or stack below mention Python, read the same idea in TypeScript: the rules still apply, the language changed.
> Sign-in uses a random session token in an httpOnly cookie, with only its hash stored. There are no JWTs. Files are stored on the server's disk. There is no job queue: a timer in the server runs the daily work (`src/server/jobs.ts`).
> `apps/web/README.md` says what is built and how to run it.

**Target:** Vertical SaaS for industrial machinery manufacturers and exporters, designed with Gabbar Engineering (Vatva GIDC, Ahmedabad) as the first design partner.

**Status:** Design document. Product model numbers and company details below come from the research brief and are **unverified** — confirm against Gabbar's current catalogue before writing seed data.

---

## 1. Architectural principles

These five rules govern every technical decision in the project.

1. **Deterministic core, probabilistic edges.** All money, tax, discount, margin, compatibility, and PO-comparison logic is plain Python code with unit tests. LLMs only extract, classify, retrieve, and draft. A model must never invent a price or approve a commercial term.
2. **Human-in-the-loop by default.** AI produces *drafts* and *recommendations*. Quotations become valid only after an authorized user approves them. Every AI action records who accepted, edited, or rejected it.
3. **Multi-tenant from day one.** Every domain row carries `tenant_id`. Postgres Row-Level Security (RLS) is the backstop; application queries still filter explicitly. The Gabbar catalogue is seeded data, never hardcoded into prompts or code. A second machinery manufacturer onboards by creating a tenant and importing its catalogue — no code changes.
4. **Start with retrieval, earn the right to automate.** Spare parts identification starts as catalogue/part-number search, then model-filtered search, and only later visual embeddings. Inquiry intake starts as paste/CSV/email, then WhatsApp/IndiaMART connectors.
5. **Cheap to run, easy to hand over.** The pilot must run on a single small VPS (≈ ₹2,500–4,000/month) with managed backups. No Kubernetes, no microservices, no fine-tuning.

---

## 2. System overview

```
                        ┌──────────────────────────────────────────┐
                        │  Channels                                │
                        │  Web form · Email · WhatsApp · IndiaMART │
                        │  (CSV/manual at first) · Dealer portal   │
                        └────────────────────┬─────────────────────┘
                                             │
                                             ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  Next.js App (App Router, TypeScript, Tailwind, shadcn/ui)                  │
│  Role-scoped dashboard: Admin · Sales · Service · Dealer · Public passport  │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     │ REST / JSON + JWT session
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  FastAPI backend (Python 3.13)                                              │
│                                                                            │
│  ┌──────────────┐  ┌─────────────────────┐  ┌───────────────────────────┐  │
│  │ Domain API   │  │ Deterministic core  │  │ Agentic AI layer          │  │
│  │ CRUD, auth,  │  │ · quotation math    │  │ · tool registry           │  │
│  │ workflows,   │  │ · GST / currency    │  │ · workflow state machine  │  │
│  │ exports      │  │ · margin guard      │  │ · RAG retrieval           │  │
│  │              │  │ · PO diff engine    │  │ · document extraction     │  │
│  └──────────────┘  └─────────────────────┘  └─────────────┬─────────────┘  │
│                                                           │                │
│                                          ┌────────────────▼───────────────┐ │
│                                          │ LLM provider adapter           │ │
│                                          │ OpenRouter (swap any model)    │ │
│                                          └────────────────────────────────┘ │
└───────────┬──────────────────────────────────┬─────────────────────────────┘
            │                                  │
            ▼                                  ▼
┌───────────────────────────┐    ┌──────────────────────────────────────────┐
│ PostgreSQL 16 + pgvector │    │ Object storage (MinIO local / R2 prod)    │
│ RLS · tsvector · vectors  │    │ Manuals, catalogue images, PO PDFs,       │
│                           │    │ complaint photos, generated quotations    │
└───────────────────────────┘    └──────────────────────────────────────────┘
            │
            ▼
   Background jobs (Celery + Redis, or APScheduler for pilot)
   · document OCR/extraction · embedding generation · follow-up reminders
   · warranty expiry alerts · nightly usage/cost rollup
```

### Stack choices and why

| Layer | Choice | Rationale |
|---|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind v4 | One codebase for the site, CRM, dealer portal and public passport |
| Backend | Next.js route handlers in TypeScript, `postgres` driver, `zod` validation | One app to run and deploy; no second language |
| Database | PostgreSQL 18 with row-level security; full-text and `pgvector` when search needs them | One datastore; the database itself keeps workspaces apart |
| Storage | Server disk now; an S3-compatible store before running more than one server | Nothing extra to operate during the pilot |
| Jobs | Work after the response for media copies; a Postgres-backed queue when reminders and extraction arrive | No Redis to run |
| LLM | OpenRouter (default Claude Haiku 5.5 for cost; swap model with one setting) | Indian SME price sensitivity; no vendor lock-in |
| PDF generation | To be chosen in TypeScript when quotations are built | Must print Gujarati and Hindi correctly |
| QR codes | `qrcode` library → SVG/PNG; token is random URL-safe string | Printable on machine nameplates; no IoT hardware |
| Auth | Random session token in an httpOnly cookie, hash stored in PostgreSQL, scrypt passwords, roles | Sessions can be ended at once; add TOTP for admin later |
| Deploy | Docker Compose → 1 VPS (4 vCPU / 8 GB RAM) | ₹2,500–4,000/month; reproducible demo and handover |

**Explicitly deferred:** fine-tuning, IoT telemetry, direct ERP/Tally database writes, Kubernetes, multi-region hosting.

---

## 3. Core data model

All tables below include `tenant_id UUID NOT NULL`, `created_at`, `updated_at` unless stated. Logical identifiers are UUIDs; human-readable codes (`Q-2027-0014`, `GEC-2027-00125`) are generated per tenant with a scoped sequence.

### 3.1 Identity and tenancy

| Table | Key fields |
|---|---|
| `tenants` | `id`, `name`, `slug`, `country`, `default_currency`, `gstin`, `brand_config` (JSON: logo, colors, quote footer, terms) |
| `users` | `id`, `tenant_id`, `email`, `password_hash`, `name`, `role` (`admin` \| `sales` \| `service` \| `dealer`), `is_active` |
| `roles_permissions` | role → permission strings (`quote.approve`, `price.edit`, `part.view`, etc.) |
| `audit_log` | `actor_id`, `entity_type`, `entity_id`, `action`, `before` (JSON), `after` (JSON), `ip` |

### 3.2 Catalogue and pricing

| Table | Key fields |
|---|---|
| `products` | `id`, `model_code` (e.g. `ST 6001 SUF`), `name`, `category`, `application`, `specs` (JSONB), `description`, `image_keys[]`, `manual_doc_ids[]`, `active` |
| `product_config_options` | `product_id`, `group` (`motor`, `stand`, `attachment`, `spare_kit`), `label`, `sku`, `price_delta`, `is_default` |
| `spare_parts` | `id`, `part_number`, `name`, `category`, `specs` (JSONB), `image_keys[]`, `unit`, `reorder_level`, `active` |
| `part_compatibility` | `product_id`, `part_id`, `fit_note`, `is_alternative`, `verified_by`, `verified_at` |
| `price_books` | `id`, `name`, `currency`, `effective_from`, `effective_to`, `customer_id?`, `dealer_id?`, `priority` |
| `price_book_entries` | `price_book_id`, `item_type` (`product` \| `part` \| `service`), `item_id`, `unit_price`, `min_margin_pct`, `notes` |
| `extra_charges` | `tenant_id`, `code` (`packaging`, `freight`, `installation`, `training`), `calc_mode` (`flat` \| `per_unit` \| `pct`), `value`, `applicable_region` |
| `tax_rules` | `tenant_id`, `country`, `category`, `gst_pct` / `hs_code`, `export_zero_rated` |

Pricing resolution order: customer-specific → dealer-specific → region/currency → tenant default. Every resolved price returns its `source_price_book_id` for auditability.

### 3.3 Sales lifecycle

| Table | Key fields |
|---|---|
| `customers` | `id`, `company_name`, `contact_person`, `phone`, `email`, `country`, `state`, `address`, `gstin`/`tax_id`, `customer_type` (`domestic` \| `export` \| `dealer`), `assigned_to` |
| `inquiries` | `id`, `source` (`email` \| `whatsapp` \| `website` \| `indiamart` \| `manual`), `raw_text`, `raw_doc_ids[]`, `extracted` (JSON), `status`, `assigned_to`, `received_at` |
| `quotations` | `id`, `number`, `revision`, `parent_id`, `customer_id`, `inquiry_id?`, `currency`, `status` (`draft` \| `pending_approval` \| `approved` \| `sent` \| `accepted` \| `rejected` \| `expired`), `template` (`domestic` \| `export`), `valid_until`, `approved_by`, `approved_at`, `total_amount`, `gross_margin_pct`, `terms_json`, `pdf_key` |
| `quotation_lines` | `quotation_id`, `line_no`, `item_type`, `item_id`, `description`, `qty`, `unit_price`, `discount_pct`, `tax_pct`, `line_total`, `source_price_book_id` |
| `approvals` | `quotation_id`, `requested_by`, `decision`, `decided_by`, `comment`, `decided_at` |
| `follow_ups` | `quotation_id`, `due_at`, `channel`, `draft_text`, `sent_at`, `owner_id` |
| `purchase_orders` | `id`, `customer_id`, `quotation_id?`, `po_number`, `po_date`, `doc_key`, `parsed_fields` (JSONB), `verified_by`, `verified_at` |
| `po_comparisons` | `purchase_order_id`, `field`, `quotation_value`, `po_value`, `severity` (`matched` \| `review` \| `block`), `note` |
| `orders` | `id`, `quotation_id`, `po_id`, `status`, `production_stage`, `expected_dispatch`, `dispatch_doc_ids[]`, `invoice_number` |

### 3.4 Installed base, service, and knowledge

| Table | Key fields |
|---|---|
| `machines` | `id`, `serial_number` (unique per tenant), `product_id`, `customer_id`, `order_id?`, `passport_token` (random, unique), `installation_date`, `warranty_start`, `warranty_end`, `location`, `status`, `qr_png_key` |
| `service_tickets` | `id`, `ticket_number`, `machine_id`, `customer_id`, `priority`, `category`, `description`, `media_keys[]`, `warranty_status`, `ai_case_summary`, `status`, `assigned_to`, `resolved_at`, `feedback_score` |
| `service_visits` | `ticket_id`, `engineer_id`, `scheduled_at`, `parts_used[]`, `work_done`, `before_after_keys[]`, `customer_signature_key`, `report_pdf_key` |
| `documents` | `id`, `tenant_id`, `kind` (`manual` \| `catalogue` \| `price_policy` \| `po` \| `quotation` \| `photo`), `scope_product_ids[]`, `title`, `storage_key`, `mime`, `extracted_text`, `version`, `approved_by` |
| `doc_chunks` | `document_id`, `chunk_index`, `text`, `embedding vector(768)`, `tsv tsvector`, `page_no` |
| `ai_runs` | `tenant_id`, `workflow`, `tool_name?`, `model`, `prompt_version`, `input_ref`, `output_json`, `tokens_in`, `tokens_out`, `cost_inr`, `latency_ms`, `actor_id`, `created_at` |

Indexing: GIN on `doc_chunks.tsv`, HNSW on `doc_chunks.embedding`, B-tree on `(tenant_id, ...)` for every hot query, partial unique on `machines(serial_number)` per tenant.

---

## 4. Deterministic engines

### 4.1 Quotation calculation engine (`core/quotation.py`)

Pure function: `calculate_quotation(input: QuoteCalcInput) -> QuoteCalcResult`.

1. Resolve unit price from `price_books` by priority and currency.
2. Apply configuration deltas and line discounts, checking `max_discount_pct` per role.
3. Compute line totals, taxable value, GST/export zero-rating, and extra charges (packaging, freight, installation, training).
4. Compute cost of goods + expenses → gross margin percentage.
5. **Margin guard:** if `gross_margin_pct < min_margin_pct`, return `BLOCKED` with the exact shortfall; only `admin` may override with a reason recorded in `audit_log`.
6. Produce a versioned, immutable calculation snapshot stored on the quotation so a later price-book change never alters an issued quote.

### 4.2 PO verification engine (`core/po_diff.py`)

Normalizes the parsed PO into the same canonical schema as the approved quotation, then diffs field-by-field:

| Field | Rule |
|---|---|
| Line quantities and model codes | exact match → `matched`, any difference → `block` |
| Unit prices, total, currency, tax | tolerance 0.5% → `review` above |
| Advance payment % | different → `review` |
| Delivery / lead time | later than quote → `matched`, earlier → `review` |
| Installation, warranty, packaging, freight | any scope change → `review` |
| Payment terms, incoterms, validity | any difference → `review` |

Output is the annotated comparison table from the brief, plus a `requires_approval` flag. **No PO is auto-accepted.**

### 4.3 Recommendation / product matching (`core/matching.py`)

Rule-based shortlist first (application tags, bag type, stitch type, needle count, capacity, product config), then LLM ranks and *explains* the shortlist using approved spec sheets. Every recommendation cites the `document_id` / `product_id` it came from. If required specs are missing, the system generates a specific clarification question list instead of guessing.

---

## 5. Agentic AI layer

### 5.1 Tool registry

The agent has no direct database access. It calls typed, permission-checked tools:

| Tool | Reads / Writes | Approval gate |
|---|---|---|
| `search_products(query, filters)` | Read catalogue + specs | — |
| `compare_products(model_a, model_b)` | Read catalogue | — |
| `get_price(item_id, customer_id, currency)` | Read price books | — |
| `get_customer_history(customer_id)` | Read CRM | — |
| `draft_quotation(line_items, charges, terms)` | **Write** `draft` quotation | Yes — before send |
| `compare_po_with_quotation(po_id, quote_id)` | Read + write comparison | Yes — before accepting PO |
| `create_service_ticket(...)` | **Write** ticket | No (triage only) |
| `list_pending_follow_ups(days)` | Read | — |
| `list_warranties_expiring(days)` | Read | — |
| `search_knowledge(query, scope)` | Read RAG index | — |
| `generate_passport_summary(serial)` | Read installed base | — |

Each tool call enforces: `tenant_id` from the authenticated session, role permission, input Pydantic validation, and an `ai_runs` trace row. Tool calls are idempotent by `request_key`.

### 5.2 Workflow state machines

Inquiry → `received` → `extracted` → `qualified` (missing specs resolved) → `drafted` → `pending_approval` → `sent` → `follow_up` → `won` / `lost`.

PO → `received` → `parsed` → `verified` → `review_required` (if any `review`/`block`) → `approved` → `order_created`.

Transitions are enforced in application code, not by the LLM. The agent can *propose* a transition; an authorized user confirms it.

### 5.3 RAG design

- **Sources:** approved product catalogues, technical manuals, price policy documents, redacted historical quotations. Never crawl the open web.
- **Chunking:** 600–900 tokens with 100-token overlap, preserving headings and tables as text; page and section metadata retained.
- **Indexing:** hybrid retrieval — `pgvector` cosine on embeddings + Postgres `tsvector` (English + Gujarati/Hindi where relevant), fused with Reciprocal Rank Fusion, then filtered by `tenant_id` and `approved_by IS NOT NULL`.
- **Grounding:** every answer must include source citations (`document title, page/section`) or explicitly state "not found in approved documents". Retrieval score below threshold → escalate to a human engineer, never hallucinate.
- **Evaluation:** a frozen set of 50–80 question/answer pairs from the real catalogue (e.g. "Which machines suit FIBC body stitching?", "Compare ST 6001 SUF and ST 901 UF") run on every prompt/index change, scoring citation accuracy and answer correctness.

### 5.4 Document intelligence pipeline

Email/PDF/WhatsApp text or image → OCR (Tesseract or PaddleOCR for low-quality photos) → structured extraction via LLM with a strict JSON schema → confidence score per field → low-confidence fields flagged for human correction → canonical record.

For POs and RFQs, extracted fields always store the **source span** (page/line or bounding box) so a reviewer can verify the AI read correctly.

### 5.5 Spare parts visual retrieval (roadmap, not MVP)

Phase 1: part number / name / machine-model filter. Phase 2: exploded diagrams with clickable hotspots. Phase 3: embedding-based visual similarity (SigLIP/CLIP) over verified catalogue photos, returning top-5 candidates with confidence and fit notes, routed to an engineer when confidence < 0.75. Do not promise automatic WhatsApp-photo identification to the customer until labelled images exist.

---

## 6. Digital Machine Passport

- Every machine gets `passport_token` (32-byte random URL-safe) and `/p/{token}`.
- QR encodes `https://<domain>/p/{token}`; printable PNG supplied for nameplate/sticker.
- Public page is unauthenticated, rate-limited, and exposes **no pricing**: model, serial, installation date, warranty status, manuals, training videos, compatible spare parts catalogue, service history, and a "Raise service request" form (photo upload + description → `service_tickets`).
- Service request form has honeypot + rate limit + optional OTP verification on phone to prevent spam.

---

## 7. API surface (representative)

```
POST   /api/auth/login                 POST /api/inquiries
GET    /api/products                   POST /api/inquiries/{id}/extract
GET    /api/products/{id}/compare      POST /api/quotations/draft
GET    /api/price-books/resolve        POST /api/quotations/{id}/submit-approval
POST   /api/quotations/{id}/approve    GET  /api/quotations/{id}/pdf
POST   /api/purchase-orders/upload     GET  /api/purchase-orders/{id}/comparison
POST   /api/machines                    GET  /api/passports/{token}
POST   /api/service-tickets            POST /api/service-tickets/{id}/visits
POST   /api/ai/ask                     GET  /api/ai/runs
GET    /api/exports/quotations.csv     GET  /api/exports/tally-json
```

`/api/ai/ask` is the "AI Sales Engineer" endpoint: it runs the agent loop (max 6 tool steps), returns an answer with citations, the tools invoked, and a cost/latency footer.

---

## 8. Security, tenancy, and compliance

- **RLS policies** on every tenant-scoped table: `tenant_id = current_setting('app.tenant_id')::uuid`, set per request from the verified JWT. Superuser bypass is disabled for the application role.
- **Public passport isolation:** a separate DB role with RLS limited to `machines` and `documents` rows explicitly marked `public_passport = true`.
- **PII:** customer phone/email encrypted at rest or restricted by role; export logs record who downloaded what.
- **File uploads:** MIME + magic-byte checks, size limits, virus scan (ClamAV optional for pilot), private bucket with short-lived signed URLs.
- **Prompt injection:** external inquiry text is delimited and treated strictly as untrusted data; tool calls cannot change tenant, role, or price-book entries; system prompt forbids committing to prices or terms.
- **Rate limiting & cost caps:** per-tenant daily token budget with hard stop + admin alert; prevents a runaway agent loop from burning the pilot's margin.
- **Backups:** nightly Postgres dump + bucket sync, 7-day retention, monthly restore drill.
- **Export compliance:** proforma invoices and shipping checklists are drafts; all commercial and export declarations are reviewed by authorized staff.

---

## 9. Non-functional targets

| Property | Target |
|---|---|
| Quotation draft generation | < 15 s end-to-end |
| PDF generation | To be chosen in TypeScript when quotations are built | Must print Gujarati and Hindi correctly |
| RAG p95 latency | < 4 s |
| Monthly infra per tenant (pilot) | ₹2,500–4,000 shared; ≤ ₹1,500 incremental per additional tenant |
| AI cost per quotation draft | ≤ ₹2–4 (target; measure from `ai_runs`) |
| Test coverage | 100% on `core/quotation.py` and `core/po_diff.py`; ≥ 70% overall |
| Availability | 99.5% (pilot; no SLA promised to customer yet) |

---

## 10. Repository layout

```
/gabbar engineer
├── ARCHITECTURE.md
├── BUILD_PLAN.md
├── docker-compose.yml
├── apps/
│   └── web/                     # Next.js dashboard + dealer portal + passport
├── services/
│   └── api/
│       ├── app/
│       │   ├── api/             # FastAPI routers
│       │   ├── core/            # quotation.py, po_diff.py, matching.py
│       │   ├── agent/           # registry.py, workflows.py, rag.py, extraction.py
│       │   ├── models/          # SQLAlchemy ORM
│       │   └── services/        # storage, pdf, email, audit
│       ├── migrations/          # Alembic
│       └── tests/
├── seed/
│   ├── gabbar_catalogue.json    # public product data, verified against site
│   └── fictional_demo.json      # fictional customers, prices, machines, POs
└── eval/
    └── rag_questions.json       # 50–80 grounded Q&A evaluation set
```
