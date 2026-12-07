# Triple F Permaculture — Operations, Security & User Guides

## 1. Privacy & Data Retention Policy

| Data Class | Fields Stored | Purpose | Retention Policy |
| :--- | :--- | :--- | :--- |
| Customer Orders (`orders`) | Name, phone (normalized key), Lilongwe zone, address notes, items, payment status | Fulfilment, Wednesday route dispatch, repeat reorder lookup | Retained for business bookkeeping & audit integrity; never shared in system alerts |
| Enquiries & Waitlist (`enquiries`, `productFollows`) | Contact channel (`whatsapp` / `email`), preferred area, product interest | Harvest availability notifications & grower sourcing | Archived/marked notified once fulfilled |
| First-Party Analytics (`analyticsEvents`, `experimentEvents`) | Ephemeral session ID (`sess-*`), page/product interaction, zero-result search strings | Smart catalogue ordering, unmet demand discovery, experiment lift | Rolled/capped (`experimentEvents` max 8,000 events) |
| Consent & Replenishment (`customerConsents`, `replenishmentPreferences`) | Explicit opt-in flag, frequency (`7/14/30d`), status (`active/paused/cancelled`) | Unchecked opt-in only; immediate customer self-service Pause/Cancel | Respects opt-out immediately across outreach & review queue |
| Security Sessions & Audit (`auditLogs`) | Role, actor name, masked IP, hashed session token | Owner security oversight & emergency session revocation | Rolling audit history; secrets/hashes never serialized to client |

---

## 2. Environment Variables & Production Deployment

Configure server-side variables via `.env` (never expose in `VITE_*` client env vars):
- `PORT=3000`
- `SESSION_SECRET`: 32+ character random HMAC secret
- `ADMIN_PASSCODE`: Optional owner master access override (hashed at runtime with per-record `scrypt`)
- `OPERATOR_PASSCODE`: Optional server-side operator seed for THE ROOM
- `GEMINI_API_KEY`: Optional; if unset, grounded deterministic analyst runs seamlessly
- `RESEND_API_KEY` & `ALERT_EMAIL_FROM`: Optional; if unset, alert inbox remains active cleanly without faking email sends
- `WHATSAPP_CLOUD_TOKEN` & `WHATSAPP_CLOUD_PHONE_ID`: Optional Cloud API integration

### Deployment Steps
1. Verify persistent storage volume mounted at `data/` (`store.json`, `store.backup.json`, `backups/`, `uploads/`).
2. Run test suite and production build:
   ```bash
   node --test server/platform.test.ts server/lab/lab.test.ts server/ops.test.ts
   npm run lint
   npm run build
   npm run start
   ```
3. Verify `/api/health`, `/api/og-check` (`1200x630`), and `https://triplefpermaculture.mw/index.php` OG headers.

---

## 3. THE ROOM — Operator Manual (Technical Headquarters)

- **Access**: Click the discreet **Field Journal** book button in the storefront footer (or navigate to `/room` / `#room`). Business staff & managers cannot sign in to THE ROOM.
- **First-Time Initialization**: If `OPERATOR_PASSCODE` env is unset, verify once using the Owner Master Code to create your isolated `operator` credentials.
- **8 Workspaces**:
  1. **Command Centre**: Schema validation, storage usage vs 50 MB limit, live uptime heartbeats (`Not enough data yet` until >= 3 probes), integration posture (`Healthy` / `Paused` / `Not configured`), and server 500 log viewer.
  2. **Access & Accountability**: Passcode rotation, read-only business team roster, active session revocation, and filterable security audit logs.
  3. **Platform Control**: Toggle 11 feature flags with versioned snapshot rollback, set Maintenance / Read-Only notice (keeping customer carts safe), manage deduplicated Alert Inbox, run SHA-256 Backup & Staging Dry-Run Restore -> Fresh-auth Production Restore, inspect Open Graph `1200×630` banner, and trigger **Replay Botanical Intro** live on the storefront.
  4. **Release Lab**: Manage 9 scheduled jobs (`Run Now`, `Dry Run`, enable/disable, reset DLQ) and stage/promote 4-gate releases.
  5. **Intelligence Lab**: Review backtest honesty summaries & Enable/Pause across 11 algorithms, control 25 Growth Modules (`ACQ/CAT/CHK/URG/RET/GEO`), and run deterministic holdout experiments with automatic complaint/cancellation guardrails.
  6. **Operator Workbench**: Track incidents, tasks/bugs/hours, service contract metadata, and export **Monthly Service Reports** (Markdown/JSON).
  7. **Business Telemetry**: Read-only funnel, unmet zero-result searches, delivery corridors, and review suppression queue.
  8. **Emergency Control**: Protected by fresh passcode + `CONFIRM EMERGENCY` + reason for Read-Only, Emergency Maintenance, Growth Kill Switch, and non-operator session revocation.

---

## 4. Plain-Language Guide for Owner, Ueli & Farm Team

- **Sign In**: Click **Management / Team Access** at the bottom of the storefront or visit `/admin`.
  - **Ueli Müller (Manager)** signs in with his individual manager email/password and manages orders, products, prices, inventory alerts, grower enquiries, Lilongwe Wednesday delivery routes, and visual sales analytics.
  - **Owner** also has access to the **Owner Settings** tab to rotate the Owner Master Code, create/disable staff accounts, and review team security activity.
- **Orders & WhatsApp**: Customers can send their basket via **WhatsApp** (`wa.me`), **SMS**, **Phone Call**, or **Copy Message**, and still track delivery stages using **My Orders**.
- **Weekly Price & Stock Updates**: Use **Farm Operations -> Catalogue Studio** or **Farm Inbox** to review weekly price sheets safely before applying.

---

## 5. Sample Monthly Service Report Format

Generated dynamically from verified telemetry inside **THE ROOM -> Operator Workbench**:
- **Availability**: Reports exact measured probe count and uptime %, or `"Not enough data yet"` when below threshold.
- **Backups**: Reports total snapshots, SHA-256 verified count, and staging restore-tested count.
- **Commerce Observed**: Non-cancelled order volume, gross MWK, published products, and tracked events.
- **Releases & Engineering**: Releases promoted/rolled back, open/resolved incidents, completed tasks, and logged hours.
