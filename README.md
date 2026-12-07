# Triple F Permaculture — Storefront, Management Portal & THE ROOM

Fresh From The Farm digital marketplace and farm operations platform for **Triple F Permaculture Ltd.** (Airwing Old Airport, Lilongwe, Malawi).

Preserves the official entry point **`https://triplefpermaculture.mw/index.php`**, Free Wednesday Lilongwe Delivery (`MWK 0`, no minimum spend), Android-resilient WhatsApp/SMS/Call ordering, a calm Business Management Portal (`/admin` / `#admin`), and a concealed **THE ROOM** Technical Headquarters (`#room` / `/room` via the footer **Field Journal** emblem).

## Quick Start

```bash
npm install
npm run dev
```

- Storefront: `http://localhost:3000/` (and `https://triplefpermaculture.mw/index.php` SSR meta support on `/index.php`)
- Business Management Portal: `http://localhost:3000/admin` or footer **Management / Team Access**
- Concealed Technical Headquarters (THE ROOM): footer **Field Journal** button -> `BotanicalJournalGate` reveal -> `/room`

## Scripts

- `npm run dev` — Start Express + Vite middleware server on port `3000`
- `npm run build` — Build production Vite client bundle (`dist/`)
- `npm run start` — Serve production Express + SSR bundle (`tsx server.ts`)
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `node --test server/platform.test.ts server/lab/lab.test.ts server/ops.test.ts` — Run unit & integration test suites

## Documentation

See [`docs/OPERATIONS_AND_GUIDES.md`](docs/OPERATIONS_AND_GUIDES.md) for:
- Privacy & Data Retention Policy
- Production Deployment & Persistence Guide
- THE ROOM Operator Manual
- Plain-Language Owner, Ueli & Team Guide
- Sample Monthly Service Report Format
