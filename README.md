# Lifeline — Blood Donation & Request Website

A responsive HTML/CSS/JavaScript blood donor community project. It includes:
- Email/password sign-up and email-or-verified-mobile/password login (Supabase cloud mode).
- Two separate profile areas: private **Personal Profile** and optional **Blood Donor Profile**.
- Donor listings with blood group, area, availability and opt-in contact sharing.
- Donor and requester mobile numbers are collected separately from login credentials. They remain private unless the person explicitly consents to share them.
- Donor profiles can use one of six illustrated avatars or upload a photo. Uploaded images are resized and stored in the public Supabase `donor-avatars` bucket; they are visible to anyone viewing donor listings.
- Blood requests with blood group, hospital/location, units and a required urgency deadline from 1 to 24 hours.
- Smart Match filters available donors using a transparent potential ABO/Rh red-cell compatibility table and optionally prioritizes mapped profiles within 15 km. It is a discovery aid only; a qualified hospital or blood bank must confirm eligibility and compatibility through screening and crossmatching.
- A dedicated nearby facilities page finds mapped hospitals, clinics and blood banks within approximately 15 km, sorted by distance, and links to directions.
- Home and Blood Requests pages use the same Supabase project. Supabase configuration is required; the app does not provide local or offline accounts and records.
- Signed-in users can view, edit, close, and reopen their own requests from their profile or the Blood Requests page.
- Requests automatically leave public listings after their requested deadline; owners can renew or reopen them for 24 hours.
- Requester names and phone numbers are held in the owner-only `request_contacts` table and are not exposed by the public listing or the base table's client column grants. A requester's phone is emailed only to opted-in matching recipients when the requester consents.
- Request forms validate phone numbers and provide explicit consent before sharing contact details.
- Matching donor alerts and offer-to-help notifications use authenticated Supabase Edge Functions. Donor alerts go only to available donors who opted in.
- Signed-in users can report a donor profile or blood request; reports are private to the reporter. Authorized moderators can review and action reports in `moderation.html`; users cannot set the review badge themselves.
- Donors may opt in to location access; exact coordinates remain private and public donor cards expose only coordinates rounded to about 1 km.
- The Blood Requests page links back to the home page, donor search, contact section, and user profile.
- An index-page Contact us section provides the Lifeline phone numbers and email address.
- Automatic activity/history records for donor registration, requests and contact/response actions.
- Location permission button and distance sorting for records with latitude/longitude.
- Responsive layout, healthcare photos and donor/request filters.

## Run it locally first

1. Extract the ZIP.
2. Open the `Lifeline` folder in VS Code.
3. Use the **Live Server** extension to open `index.html`. Geolocation generally requires `localhost` or HTTPS.
4. Without Supabase configuration, account, donor and request features are unavailable. The site displays a setup message instead of creating local accounts or showing fabricated records.

## Data sources

- Donor profiles, blood requests, and activity history are stored in the Supabase project you configure. The app intentionally ships with no donor or patient records; real listings come from users who choose to register or post requests.
- Nearby hospitals, clinics, and blood banks are looked up live from OpenStreetMap through its Overpass services. Coverage and freshness vary by location, and the service may be unavailable; users should call facilities to confirm services and availability.
- The nearby-facility request goes through the public `nearby-facilities` Supabase Edge Function, which validates coordinates and proxies the fixed 15 km OpenStreetMap query. The caller's coordinates are sent to that function and the Overpass provider for the search; Lifeline does not store them.
- Smart Match uses the ABO/Rh compatibility rules included in `smart-match.html` to find potential red-cell donor matches. This is not a separate donor dataset or medical advice; a qualified hospital or blood bank must determine actual compatibility.
- Do not add real personal, donor, or patient data to the repository for testing. Use separate test accounts and clearly fictitious records in a non-production Supabase project.

## Deploy nearby facility search

The nearby facilities feature uses a public Supabase Edge Function so the browser does not contact Overpass directly. It accepts only valid coordinates and runs a fixed 15 km healthcare-facility query; it does not require email-provider secrets or donor authentication.

1. Configure `supabase-config.js` with your Supabase project URL and publishable/anon key as described below.
2. Install and log in to the Supabase CLI, then link this folder to your project with `supabase link --project-ref YOUR_PROJECT_REF`.
3. Deploy the function with `supabase functions deploy nearby-facilities`. The `supabase/config.toml` file configures this public search endpoint to accept requests without a user session.
4. Publish the frontend pages. The Nearby Facilities page and the Blood Requests page both call this function.

## Turn on real cloud accounts and synced data (Supabase Free tier)

1. Create a project at https://supabase.com/ and wait for it to finish provisioning.
2. In the Supabase dashboard, open **SQL Editor → New query**.
3. Paste all of the current `supabase-schema.sql` and click **Run**. Re-run it after pulling schema updates; it creates the shared public views, ownership-enforced private contact policies, the public donor-photo bucket with owner-only upload/delete policies, report/moderator RPCs and response rate-limit records.
4. Open **Project Settings → API** (or **Connect**) and copy:
   - Project URL
   - Publishable/anon key (safe for browser use when RLS policies are configured)
5. Open `supabase-config.js` and add the project URL and publishable/anon key. Both site pages use this file:

   ```js
   window.LIFELINE_SUPABASE_CONFIG = {
     url: "https://YOUR_PROJECT.supabase.co",
     anonKey: "YOUR_PUBLISHABLE_OR_ANON_KEY"
   };
   ```

6. In Supabase **Authentication → URL Configuration**, add your local site URL and deployed HTTPS URL to allowed redirect/site URLs (for Live Server, commonly `http://127.0.0.1:5500`). The deployed URL is used for password-reset links.
7. To allow users to sign in immediately after sign-up without clicking a confirmation link, open **Authentication → Providers → Email** and turn off **Confirm email**. With confirmation disabled, Supabase returns an active session at sign-up and Lifeline signs the user in automatically. If it remains enabled, Supabase requires email confirmation and the frontend cannot bypass that server-side security setting. Disabling confirmation can increase fake-account abuse; use rate limits and other abuse protections before a public launch.
8. To use phone-number/password login, enable the **Phone** provider in Supabase Authentication and configure an SMS provider. A phone can sign in only after it is registered and verified as the Supabase Auth phone identity; the separate donor/requester contact numbers are not login credentials. Enter the phone in international format, including `+` and country code.
9. Refresh the site. The auth modal confirms that configuration values are present; it does not prove the database or functions are deployed. A real read is verified when donor and request listings load without an error.

## Enable email alerts and offer notifications

Email delivery requires deployed Supabase Edge Functions and a Resend account. Function sources: `supabase/functions/notify-blood-request/index.ts` (matching donor alerts) and `supabase/functions/notify-request-owner/index.ts` (an offer-to-help notification).

1. Install and log in to the Supabase CLI, then link the project with `supabase link --project-ref YOUR_PROJECT_REF`.
2. Set provider secrets in the CLI. Never put these values in browser JavaScript:

   ```text
   supabase secrets set RESEND_API_KEY=YOUR_RESEND_API_KEY
   supabase secrets set NOTIFICATION_FROM_EMAIL="Lifeline <alerts@your-verified-domain.example>"
   supabase secrets set SITE_URL=https://your-site.example
   ```

   Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions.
3. Deploy the functions:

   ```text
   supabase functions deploy notify-blood-request
   supabase functions deploy notify-request-owner
   supabase functions deploy delete-account
   ```

4. Donors must opt in under their donor profile. Matching alerts go only to available donors in the request city with the matching blood group. An email links to the signed-in donor preference screen so recipients can turn alerts off. A requester phone is included only with requester consent. An offer-to-help email includes a donor phone number only if that donor chose to share it.

If an email function or provider is not configured, the request remains saved in Supabase and the page reports that email could not be sent.

## Verify cloud mode before real use

Use test accounts and fake requests only; do not test with real patient or donor information.

1. Apply the current `supabase-schema.sql`, configure the browser URL/public key, and deploy both email functions.
2. Create two separate test accounts with reachable test inboxes. Register one as an opted-in donor; create a test request from the other account.
3. Verify both accounts can see public records, each can edit only their own profile/requests, and requester phone numbers are not returned by public views.
4. Verify the donor alert reaches only the opted-in matching test account, an offer-to-help email reaches the request owner's test inbox, and the responder phone is absent unless shared.
5. Verify an expired request disappears publicly but remains in the owner's history and can be renewed. Send a report; an authorized moderator should see it at `moderation.html`.
6. Test location permission denied and granted. Confirm cards sort by approximate distance and the public `public_donors` view returns rounded, not precise, coordinates.

Live verification still requires your own Supabase project and Resend sender/API key. Never paste private service-role or Resend keys into chat or browser code.

### Enable moderator access

Moderation requires a trusted role claim on each moderator's Supabase Auth user. A project owner must set the user's **app metadata** (not user-editable metadata) to:

```json
{"role":"moderator"}
```

Use the Supabase Dashboard or a trusted server-side admin tool to set this claim, then have the moderator sign out and back in so the JWT refreshes. Never allow a browser client to assign its own moderator claim. The moderator screen uses security-definer RPCs that verify this trusted claim. “Take action” removes the donor listing or request from public views and marks it reviewed; it does not verify medical eligibility, blood availability, or a completed donation.

## Password reset and account removal

The login form supports resending signup confirmation and requesting a password reset. Confirm the deployed site URL is in Supabase Auth's redirect allowlist. A signed-in user can remove only their donor listing, or permanently delete their account from the profile; deploy `delete-account` first. The function verifies the caller token and deletes only that caller. Linked Lifeline records are removed by their database foreign-key cascades.

## Hosting

The repository includes a GitHub Actions workflow that deploys the static frontend to GitHub Pages when `main` is updated, or when started manually from the Actions tab.

1. Configure `supabase-config.js` with the project URL and public publishable/anon key. Never add a service-role key or provider secret to this file.
2. In the GitHub repository, open **Settings → Pages** and set the build and deployment source to **GitHub Actions**.
3. Push to the `main` branch or run **Deploy Lifeline to GitHub Pages** from the Actions tab. The workflow publishes only the frontend pages, JavaScript, stylesheet and Supabase browser configuration; it does not publish schema, tests, or Edge Function source.
4. Add the deployed HTTPS site URL to Supabase Authentication URL Configuration.

GitHub Pages only hosts the frontend: apply `supabase-schema.sql` and deploy Supabase Edge Functions separately. You can also host the static files on Cloudflare Pages or another static host; no build command is needed.

Run the local checks with `npm test`. GitHub Actions runs the same Node.js checks for pushes and pull requests. These checks validate JavaScript syntax and important configuration/access-control invariants; they do not replace a live Supabase test with separate accounts.

## Important security / product notes

- Never use a Supabase `service_role` secret in browser JavaScript. Only use the public publishable/anon key and keep Row Level Security enabled.
- Public requests are served through `open_blood_requests`, which replaces patient/requester names with a generic label. The base table's column grants also omit the name column. Names and phone numbers are stored in the owner-only `request_contacts` table.
- Public requests show a generic requester label rather than the patient/requester name. Public donor cards show the display name the donor chooses, blood group, city/area, availability and note. Donor and requester mobile numbers are private unless the owner explicitly consents to share them. Precise coordinates are private; the public view rounds them to about 1 km for approximate sorting.
- Expired requests are filtered from the public view; owners must renew an expired request before it appears again.
- Reports are stored privately and require a human moderator to review them in `moderation.html`. Moderator access is controlled by a trusted Supabase app-metadata role claim.
- The **Details reviewed** badge is set only through a moderator-controlled database update and is not a medical or donation verification.
- Email delivery is not guaranteed and requires deployed functions and Resend configuration. Lifeline does not send SMS or push alerts.
- Lifeline is not an emergency service. For urgent or life-threatening cases, contact local emergency services and the hospital/blood bank directly.
- Donation history means actions recorded in Lifeline; it does not verify a completed donation or determine medical eligibility. Users should confirm donor eligibility and all urgent requirements with a qualified blood bank/hospital.
- Do not store patient IDs, medical reports, or unnecessary sensitive medical information in requests.
- Supabase configuration is required for account, donor and request features. The app does not store passwords, accounts or records in browser storage.
- Requesting contact with a donor who has not shared a phone number records your interest in your history; it does not notify the donor. The “I may be able to help” request action does send an email when its Edge Function is deployed and configured.
- Confirm the support phone numbers and email shown publicly in `index.html` are addresses you intend to publish before deploying.
- Before launch, publish a privacy notice and terms that match your deployment and applicable legal requirements. Donor contact details and precise locations are sensitive; collect them only as needed and explain how they are used.
- Signed-in donors can download a CSV of their own profile from the Blood donor profile tab. It may include their mobile number and saved coordinates, so keep the exported file private.

## Folder structure

- `index.html` — page and modals
- `styles.css` — responsive styling
- `app.js` — UI and Supabase integration
- `supabase-config.js` — shared public Supabase project configuration
- `supabase-schema.sql` — tables, indexes, row-level security and profile trigger
- `supabase/functions/notify-blood-request/index.ts` — authenticated, opt-in donor email notifications
- `supabase/functions/notify-request-owner/index.ts` — authenticated offer-to-help email notifications
- `supabase/functions/delete-account/index.ts` — authenticated self-service account deletion
- `supabase/functions/nearby-facilities/index.ts` — public, coordinate-validated OpenStreetMap facility-search proxy
- `supabase/config.toml` — Edge Function JWT configuration
- `moderation.html` — moderator report review screen (trusted moderator claim required)
- `smart-match.html` — potential donor matching by recipient blood group, area and optional nearby distance
- `nearby.html` — nearby hospitals, clinics and blood banks within approximately 15 km
- `tests/project.test.mjs` — project configuration and security-invariant checks
- `.github/workflows/quality.yml` — Node-based checks on pushes and pull requests
- `.github/workflows/deploy-pages.yml` — deploys the static site to GitHub Pages
- `README.md` — setup instructions
