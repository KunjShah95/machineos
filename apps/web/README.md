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

## Connect WhatsApp

1. Put your Meta app secret in `.env.local` as `META_APP_SECRET`. Never paste it in chat or commit it.
2. In the Meta app, set the webhook to `https://YOUR-DOMAIN/api/webhooks/whatsapp`, with `META_VERIFY_TOKEN` from `.env.local`, and subscribe to `messages`. Meta needs a public HTTPS address.
3. In MachineOS, open Settings and enter the phone number ID, business account ID and permanent token.

Sending and receiving have only been tested against a fake of Meta's API so far.

## Where things are

- `src/server/routes.ts`: every API route. `whatsapp.ts`: Meta. `security.ts`: passwords, sessions, encryption.
- `src/server/access.ts`: what each role can see and change. `chats.ts`: team chats and groups.
- `src/app/api/webhooks/whatsapp`: messages coming in
- `db/*.sql`: schema, applied in name order. Each workspace is separated by row-level security.
- `src/components/crm/`: CRM screens. `page.tsx` holds the slide between pages.
- `src/lib/keep.ts`: autosave, unsent drafts, remembered search and scroll
- `src/lib/i18n-text.ts`: English, Hindi and Gujarati text. **Drafted, not yet checked by a native speaker.**
- `src/components/home/`, `cloth*.tsx`: marketing pages and the fabric effect
- `src/lib/pilot.ts`: pilot price, limits and FAQ text

## Not set up

- Account emails: forgot password and email verification say so and send nothing.
- `PILOT_WEBHOOK_URL`: until it is set, the pilot form tells visitors it isn't connected.

## Photos

Pexels licence: `machine-head.jpg` (photo 5894261), `stitching-line.jpg` (photo 17710109).
