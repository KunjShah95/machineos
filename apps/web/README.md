# MachineOS web

Marketing site, sign-in and the WhatsApp-first CRM. One Next.js 16 app: pages, API and webhook. PostgreSQL for data. No separate backend.

## Run it

    npm install
    npm run db          # creates and starts a local database on port 5544 (needs PostgreSQL 18)
    npm run seed        # demo workspace, local database only
    npm run dev

Demo sign-ins, one per role: `demo@machineos.test` (admin), `sales@machineos.test`, `service@machineos.test`, `marketing@machineos.test`, `accounts@machineos.test`. Password for all: `demo-machine-2026`

    npm test            # needs `npm run db`; uses the separate machineos_test database
    npm run typecheck
    npm run lint
    npm run build

## Move to Supabase

The database and uploaded files can live in Supabase. Sign-in stays the app's own, stored in that database.

1. Make a new, empty Supabase project, in a region near your customers (Mumbai for India).
2. In Data API settings, turn the Data API off. The app never uses it. The move also locks it out of every table, so this is a second lock.
3. Put these in `.env.local`. Never paste them in chat or commit them.
   - `MIGRATION_URL`: Connect > Session pooler (port 5432), with your database password filled in
   - `SUPABASE_URL`: the project URL
   - `SUPABASE_SECRET_KEY`: Settings > API Keys > secret key (`sb_secret_...`)
4. Start the local database with `npm run db`, then run `npm run supabase`. To begin without any data: `npm run supabase -- --empty`.

It makes the tables, a login for the app that can't skip row security, and a private bucket. Then it moves your records and files, compares every record, and writes `DATABASE_URL` into `.env.local`. If a record doesn't match, no records are saved. Nothing local is deleted, and running it again never writes over data. Everyone signs in again afterwards.

On the server, set `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and the **same** `TOKEN_KEY`. Leave `MIGRATION_URL` out. After a new file appears in `db/`, run `npm run supabase -- --empty` again to add it.

Tested against Supabase's own database (17.12) and storage programs running locally, not yet against a live project.

## Put it on Vercel

Do "Move to Supabase" first. Vercel keeps no files and has no database of its own.

1. In Vercel: Add New > Project, choose this repository, and set **Root Directory** to `apps/web`.
2. Under Environment Variables, for **Production only** (test versions of the site would otherwise change your real data):
   - `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `TOKEN_KEY`: the same as in your `.env.local`. **Not** `MIGRATION_URL`.
   - `CRON_SECRET`: a new random text of 32 letters and numbers. Reminders don't go out without it.
   - `META_APP_SECRET`, `META_VERIFY_TOKEN`, `AI_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`: when you use them.
   - `NEXT_PUBLIC_SITE_URL`: your own domain, once you have one. Until then links and QR codes use the `.vercel.app` address, so don't print QR codes yet.
3. Deploy. A change to a variable only counts after a new deploy.

It runs in Mumbai (`bom1` in `vercel.json`). If your Supabase project is somewhere else, change that to a region near it.

On Vercel one file can be 4 MB at most. Larger photos are made smaller before sending; a larger PDF, video or recording is refused with a message. Vercel's free plan is for personal, non-commercial use: check their terms before real customers use it.

If pages fail with "max clients reached", raise the pool size in Supabase (Database settings), or set `DATABASE_POOL` to 2.

## Connect WhatsApp

1. Put your Meta app secret in `.env.local` as `META_APP_SECRET`. Never paste it in chat or commit it.
2. In the Meta app, set the webhook to `https://YOUR-DOMAIN/api/webhooks/whatsapp`, with `META_VERIFY_TOKEN` from `.env.local`, and subscribe to `messages`. Meta needs a public HTTPS address.
3. In MachineOS, open Settings and enter the phone number ID, business account ID and permanent token.

Sending and receiving have only been tested against a fake of Meta's API so far.

## What runs by itself

`src/instrumentation.ts` starts a check every 5 minutes. For each company that switched it on (Reminders, "Automatic"), it sends the due reminders once a day and makes tasks for machines due for service. The database hands each company to one server only, so two servers never send twice. On Vercel, which has no server that stays on, `vercel.json` calls `/api/cron` once an hour from about 8:30 AM to 7:30 PM India time instead.

Limits, all in `sendDue`: only wording Meta approved, between 8 AM and 8 PM India time, one message per customer per day, at most 50 per company per day, never after STOP, and follow-ups only to people who have written to you.

## AI reading

Off until `AI_KEY`, an [OpenRouter](https://openrouter.ai/settings/keys) key, is in `.env.local` **and** an admin ticks "AI reading" in Settings. The default model is `anthropic/claude-haiku-5.5`; change it with `AI_MODEL`. Requests go only to hosts that OpenRouter lists as not collecting data. `AI_URL` switches to another service with an OpenAI-style chat endpoint. It reads WhatsApp inquiries and purchase orders into a form. It never sets a price, accepts an order or sends a message. Customer names and your prices are not added to an inquiry request, but the messages themselves are sent.

It has only been tested against a stand-in so far, not a real AI service. PDF reading needs a model that accepts files. Pasted text always works.

## Factory floor, loading and direct sales

1. In Factory, "Steps and PINs": write your steps and give each worker a PIN. A worker needs no login.
2. Open an order, "Make job cards", and print them. A worker scans the card with a phone, enters the PIN once, and starts and finishes steps. The order moves from confirmed to making to ready by itself.
3. Open the order, "Load by scanning". Scan each machine into the truck. A wrong or unfinished machine is refused. Sending makes the delivery challan.
4. Direct sales: counter, phone, website or marketplace. One form makes the sale, the GST invoice and the payment, and an order if it has to be delivered. Marketplace orders come in by pasting rows from Excel. There is no live link to a marketplace yet.
5. Stock, "Finished goods": count what you keep ready. Only counted products go up and down by themselves.

The camera works only on an HTTPS address (or localhost). Typing the number always works.

Not built: e-invoice (IRN) and making the e-way bill. The app only prints a number you type in. Check with your accountant if your turnover needs e-invoices. Also not built: prices in other currencies, and an invoice for part of an order.

## Before you print QR codes

The code on each machine and job card contains `NEXT_PUBLIC_SITE_URL`. Set it to your final web address and rebuild first. Codes printed with another address stop working when it changes.

## Where things are

- `src/server/po.ts`, `src/lib/po.ts`: purchase order check. `orders.ts`: stages and tracking page. `machines.ts`: QR and service. `stock.ts`: material, what products use, supplier orders.
- `floor.ts`: job cards, steps, worker PINs. `dispatch.ts`: loads and challans. `sales.ts`: direct sales. `credits.ts`: credit notes. `src/lib/jobs.ts`: which step may be done now.
- `today.ts`, `src/components/today/`: the first screen, one layout for every role. `src/lib/notices.ts` decides who is told what.
- `src/server/connect.ts`, `bucket.ts`, `scripts/supabase.mjs`: Supabase connection, files and the move
- `src/server/ai.ts`: the only file that talks to the AI service, with a daily limit per company
- `src/app/(public)`: pages opened from a link or a QR code, without signing in

- `src/server/routes.ts`: every API route. `whatsapp.ts`: Meta. `security.ts`: passwords, sessions, encryption.
- `src/server/access.ts`: what each role can see and change. `chats.ts`: team chats and groups.
- `src/app/api/webhooks/whatsapp`: messages coming in
- `db/*.sql`: schema, applied in name order. Each workspace is separated by row-level security.
- `src/components/crm/`: CRM screens. `page.tsx` holds the slide between pages.
- `src/lib/keep.ts`: autosave, unsent drafts, remembered search and scroll
- `src/lib/i18n-*.ts`: English, Hindi and Gujarati text. **Drafted, not yet checked by a native speaker.**
- `src/components/home/`, `cloth*.tsx`: marketing pages and the fabric effect
- `src/lib/pilot.ts`: pilot price, limits and FAQ text

## Not set up

- Account emails: forgot password and email verification say so and send nothing.
- `PILOT_WEBHOOK_URL`: until it is set, the pilot form tells visitors it isn't connected.

## Photos

Pexels licence: `machine-head.jpg` (photo 5894261), `stitching-line.jpg` (photo 17710109).
