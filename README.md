# RED CODE MVP

Staff-only emergency medical summaries from a QR or NFC pass. Student prototype for the SEVA FIRST Innovation Challenge 2026 (Shravani Maind and Soham Dahale).

Use fictional patients only. This has had no clinical, legal or security review.

## Run it

Needs Node 22.13 or newer. No packages to install.

    node server.js

Open http://localhost:3000. For the video, run `node seed.js` once first: it creates ready-made demo accounts (see below). Run the tests with `node --test test/api.test.js`.

## Try the full demo (5 minutes)

1. **Sign up** as a patient (Create an account). Demo mode shows your one-time code on screen. Fill in your record, add a contact, save.
2. Open **My pass** and copy the pass link. Opening it as a stranger shows a locked page and alerts your contacts.
3. In a second browser window, **sign up as medical staff**. The account waits for approval.
4. In a third window, sign in as the admin `admin@redcode.demo` and approve the staff account.
5. Staff sign in, paste the pass link, choose a reason, **Break glass and open**. The summary shows for 30 minutes, in English plus the patient's language.
6. Back as the patient, see **Who opened it** (person, role, hospital, time, duration) and **Alerts**.

## What it does

- Sign up and sign in with an email one-time code (5 minute expiry, 3 tries).
- Patient: edit record, paste report text and review suggestions before saving, replace pass code, download data, delete account.
- Staff: doctors and nurses see the clinical summary. Front desk sees identity and contacts only. Admin approval is required.
- Every open and close is logged. Emergency contacts are alerted with no medical details.
- Records encrypted at rest (AES-256-GCM). Hash-chained audit log. HttpOnly session cookie, CSRF header, strict CSP, rate limits.

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| PORT, HOST | 3000, 0.0.0.0 | Where it listens |
| BASE_URL | http://localhost:PORT | Address used inside QR codes |
| DATA_DIR | ./data | Database and key |
| REDCODE_KEY | generated in data/master.key | Encryption key |
| DEMO_MODE | on | Set `DEMO_MODE=0` in real use. Stops codes showing on screen |
| ADMIN_EMAIL | admin@redcode.demo | First hospital admin |
| TRUST_PROXY | off | Set to 1 behind a reverse proxy |
| SECURE_COOKIES | off | Set to 1 when served over HTTPS (required in real use) |
| OTP_WEBHOOK_URL, ALERT_WEBHOOK_URL | none | Where to POST codes and alerts (connect an email or SMS service) |

## Not included

- Real email and SMS. Until a webhook is set, codes and alerts show on screen (demo only).
- ABDM / ABHA integration. The ABHA field is a typed number, nothing is fetched.
- NFC writer app. The QR works now. NFC needs a small phone app.
- Checking staff against the real Health Professional Registry. Admins approve by hand.
- Translations are a short glossary. A medical translator must review them.
- Production hosting: HTTPS, backups, key management, penetration test, DPDP Act review. A Dockerfile is included but untested.

## Ready-made demo accounts (for recording)

Run `node seed.js` once before `node server.js`. Sign in with an email and type the code shown on screen.

| Email | Role |
|---|---|
| anita@redcode.demo | Patient, India (Hindi + English) |
| hans@redcode.demo | Patient, visitor (German + English) |
| doctor@redcode.demo | Doctor (approved) |
| nurse@redcode.demo | Nurse (approved) |
| desk@redcode.demo | Front desk (approved, identity and contacts only) |
| admin@redcode.demo | Admin (approve pending@redcode.demo) |
