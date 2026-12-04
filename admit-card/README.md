# School Admit Card Maker – Multi-School SaaS (Supabase + Razorpay)

> **Quick start without Node/terminal: read `SETUP_EASY.md`** (uses `RUN_THIS_SQL_FIRST.sql` and the paste-ready files in `paste-in-dashboard/`). The sections below describe the CLI route.

Your existing offline app (all features kept) upgraded to a multi-school system:

* **School panel** `web/index.html` – register/login, students, subjects, exams, timetable, Card Designer, admit cards, **Subscription**, **Payment History**, receipts, import of old local data.
* **Super Admin panel** `web/admin.html` – dashboard, schools, subscriptions, payments, pricing, Razorpay settings, reports (CSV/Excel), activity logs, invoice settings.
* **Backend** `supabase/` – Postgres schema + Row Level Security, 4 migrations, 5 Edge Functions (Razorpay).
* Leave `web/config.js` empty and the app still runs exactly like before (offline, LocalStorage, no login, no payments).

```
web/                  frontend (static files – host anywhere)
supabase/migrations/  0001 schema · 0002 RLS · 0003 functions/RPC · 0004 storage bucket
supabase/functions/   create-order · verify-payment · razorpay-webhook · admin-razorpay · admin-delete-school
tests/                SQL tests · Razorpay logic tests · Playwright UI tests (mock Supabase)
```

## 1. Supabase setup (15 min)

1. Create a project at supabase.com (Postgres **15+** required – the default).
2. **Database → Extensions**: enable `supabase_vault` (migration 0004 tries too).
3. **SQL Editor**: run, in order, the full contents of `0001_schema.sql`, `0002_rls.sql`, `0003_functions.sql`, `0004_storage_and_seed.sql`. (Or `supabase db push` with the CLI.)
4. **Authentication → Providers → Email**: enabled. Recommended: keep "Confirm email" ON. **Authentication → URL Configuration**: set *Site URL* to the URL where you host `web/` (needed for confirmation and password-reset links).
5. **Project Settings → API**: copy *Project URL* and the **anon public** key into `web/config.js`. **Never** put the `service_role` key anywhere in `web/`.

## 2. Create the first Super Admin

Public sign-up can only ever create `school_admin` accounts (the DB trigger ignores any role sent by the browser).
1. Register normally in the app (or Authentication → Users → *Add user*) with the email you want as admin.
2. In the SQL Editor (owner only) run: `select public.make_super_admin('you@example.com');`
3. Open `web/admin.html` and sign in. Super admins have no access to student rows, only to the admin RPCs.

## 3. Deploy the Edge Functions

```bash
npm i -g supabase            # or use npx supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy create-order verify-payment admin-razorpay admin-delete-school razorpay-webhook --no-verify-jwt   # each function checks the user's token itself; gateway JWT check off (avoids CORS pre-flight errors)
supabase secrets set ALLOWED_ORIGIN=https://your-domain.com    # CORS (comma separated list)
```
`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically into Edge Functions.

## 4. Razorpay setup

**Test mode first**
1. Razorpay Dashboard → switch to *Test Mode* → Settings → API Keys → Generate. 
2. Dashboard → Settings → Webhooks → Add: URL = `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` (also shown in Super Admin → Razorpay Settings); choose your own **webhook secret**; events: `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`.
3. Super Admin → **Razorpay Settings**: paste Test Key ID, Key Secret and Webhook secret → *Test connection* → set mode **Test**, payments **Enabled** → Save. Secrets are stored encrypted in Supabase Vault and never shown again.
4. Pay with Razorpay test cards/UPI (`success@razorpay` / `failure@razorpay`).

**Going live**: complete Razorpay KYC → Live API keys + a *live* webhook (same URL, new secret) → paste into the *LIVE* block → *Test live connection* → switch mode to **Live**. Orders remember the mode they were created in. (Alternative to the UI: `supabase secrets set RAZORPAY_KEY_ID_TEST=… RAZORPAY_KEY_SECRET_TEST=… RAZORPAY_WEBHOOK_SECRET_TEST=…` and `_LIVE`; the Vault values win if both exist.)

## 5. Pricing & subscriptions

Super Admin → **Pricing Settings**: default ₹ per class per exam (₹10), validity days (365), optional tax % + label (0 = none), per-class price overrides, enable/disable purchases, "allow repurchase while active" (OFF by default). Price/tax/validity are **snapshotted** on every purchase; later price changes never alter existing subscriptions.
* One subscription = **session + examination + class**. Buying Class 1–3, later Class 1–4 charges only Class 4.
* Unique partial index guarantees one active entitlement per school/exam/class even with two browser tabs paying at once (second payment extends validity instead).
* Expired subscriptions never block viewing students or editing the school profile – only generation/printing of admit cards.

## 6. Hosting the frontend

`web/` is plain static HTML/JS: Netlify, Vercel, Cloudflare Pages, GitHub Pages, S3, or any web server. Must be served over **https** (Razorpay + Supabase auth). Set the URL as Supabase *Site URL* and in `ALLOWED_ORIGIN`. Excel import/export: add `xlsx.full.min.js` to `web/lib/` (see the note file there) or let it load from the CDN.

## 7. Security model (what is enforced where)

| Rule | Enforced by |
|---|---|
| No cross-school data | RLS on every table (`school_id = current_school_id()`), composite FKs `(school_id, examination_id)` |
| Nobody can make themselves super admin / change school or status | column-level grants + trigger forces `school_admin` |
| Price is never trusted from the browser | `create-order` only receives exam + classes; amount comes from `_quote()` |
| Payment success is never trusted from the browser | `verify-payment` checks HMAC signature, re-fetches the payment from Razorpay, checks order + exact amount, then `finalize_payment()` (row-locked, idempotent) |
| Webhooks | HMAC of the raw body, event-id dedupe table, idempotent handlers |
| Razorpay secrets | Supabase Vault / function env only; write-only in the UI |
| Admit-card generation | `authorize_admit_cards()` RPC checks active, unexpired entitlement per student class and logs it |
| Suspended school | RLS returns nothing; login shows a "suspended" screen |

**Honest limitation:** admit cards are rendered in the browser (that is how the original app prints). The server decides *which students may be generated* and refuses/logs everything else, and the UI never renders unauthorised cards – but a determined developer could still render a card HTML locally from data they legitimately own. Hard enforcement would need server-side PDF rendering, which is not part of this version.

## 8. Moving existing local data to the cloud

Log in once in the same browser that holds the old data → sidebar **Import Local Data** → *Import into my account*. It adds students/subjects/exams/timetables/settings (ids converted to UUIDs, duplicate scholar numbers and subject names skipped, nothing deleted). Delete the local copy afterwards if you wish. Backup/Restore also works in cloud mode (restore replaces your school's data).

## 9. Running the tests

```bash
# SQL (needs any local Postgres 15+; tests/00_supabase_stub.sql emulates auth/roles/vault)
bash tests/run_sql.sh && psql saas_test -f tests/10_sql_tests.sql | grep -E "PASS|FAIL"
# Razorpay signature/paise logic
node --experimental-strip-types tests/razorpay_logic.test.mjs
# UI (Playwright + in-browser mock Supabase)
node tests/ui/cloud_ui.test.js && node tests/ui/admin_ui.test.js
```

## 10. Manual testing checklist (do this on your Supabase + Razorpay *test* project)

- [ ] Register school A and B; log in as each; A cannot see B's students (try changing ids in dev-tools).
- [ ] Confirm-email and forgot-password emails arrive and the links work.
- [ ] `make_super_admin` works; a normal user opening `admin.html` is refused.
- [ ] Add students/exam/timetable; reload – everything persisted; logo & signature appear on cards after reload.
- [ ] Generate cards with no subscription → "Subscription Required"; no cards shown; Print also blocked.
- [ ] Buy Class 1–3 for an exam → test payment succeeds → classes active, receipt shown, cards generate for Class 1–3 only.
- [ ] Buy again with Class 1–4 → only Class 4 charged. Owned classes are disabled.
- [ ] Close the Razorpay popup / use `failure@razorpay` → nothing unlocked; retry works.
- [ ] Pay, then close the tab before returning → webhook unlocks it within seconds (check Payment History).
- [ ] Super Admin: change price → new purchase uses new price; old subscription unchanged. Disable purchases → school sees message.
- [ ] Manual grant, extend, suspend/resume, cancel a subscription → school behaviour follows immediately.
- [ ] Suspend a school → it is locked out; re-activate → works again. Delete a school → its payments/receipts remain in reports.
- [ ] Razorpay Dashboard → refund a test payment → status becomes refunded/partially refunded and access is revoked on full refund.
- [ ] Reports: run each, export CSV and Excel; school-wise total equals dashboard revenue.
- [ ] Expiry: set `expires_at` of a `subscription_classes` row in the past → generation blocked, class can be bought again.
- [ ] Offline mode: empty `config.js` → app behaves exactly as before.

## 11. Known gaps / notes

* Tested here against a local Postgres 16 (stubbed Supabase auth/vault) and a mocked Supabase/Razorpay in the browser. **Not tested against a real Supabase project, real Razorpay, or Deno runtime** – please run the checklist above in test mode before going live. Edge Functions are type-checked and the signature logic is unit-tested, but they were not executed on Deno.
* Student photos stay inside the `students.photo` column (uploaded photos as compressed data URLs, or a direct link). Logo and signature use Storage.
* The UI uses the original lightweight CSS (not Bootstrap) to keep every existing feature unchanged.
* Schedule `select public.expire_due_subscriptions();` with pg_cron if you want status flags flipped without traffic (access is already time-checked on every request, so this is cosmetic).
