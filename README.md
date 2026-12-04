# TicketRebel

An AI-run UK parking appeal service. Customers upload a photo of a parking ticket, get a free AI assessment,
and can buy an AI-written (and AI-checked) appeal letter.

## How it runs
- **Cloudflare Worker** (`src/index.js`) serves the site (`public/`) and the API.
- **Durable Object with SQLite** (`src/store.js`) stores cases and the action log. Nothing to provision.
- **Agents** (`src/ai.js`): Intake + Analyst (vision), Writer, Critic, Case manager, Support (inbound email), CEO (daily digest).
- **Rules knowledge base** (`src/rules.js`), included in every agent prompt.
- **Stripe Checkout** (`src/stripe.js`), with no webhook: payment is confirmed on return, plus a 30-minute cron sweep.
- **Amazon SES** (`src/email.js`) for outbound email.
- **Cron**: every 30 min (missed payments, stuck letters), 08:00 UTC (deadline reminders, 90-day purge, CEO digest).

## Secrets (Cloudflare dashboard → Worker → Settings → Variables and Secrets, type "Secret")
`ANTHROPIC_API_KEY`, `STRIPE_SECRET_KEY`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `ADMIN_TOKEN`, `ADMIN_EMAIL`

## Local dev
Put the secrets in `.dev.vars` (gitignored), then `npm run dev`. For offline testing, `ANTHROPIC_BASE_URL`,
`STRIPE_BASE_URL` and `SES_ENDPOINT` can point at mock servers.

Not legal advice. Not affiliated with any parking operator, council, POPLA, IAS or tribunal.
