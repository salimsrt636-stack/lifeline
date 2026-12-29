# Lifeline backend activation

The public site works without this setup. Background delivery and shared availability dates require it. Use the existing Supabase project `rdpixosnvhxsbhrczmna` with the project's schema, dashboard, response, peer and donor permission migrations already installed.

## Windows quick setup

For a first-time setup, open the Lifeline folder in VS Code. Run this command in PowerShell when you are ready to change the backend. If you have previously configured VAPID or an inbox webhook, review section 3 first to avoid duplicate deliveries or replacing your keys.

```powershell
.\tools\setup-backend.ps1
```

Type `SETUP` when prompted. Sign in to Supabase. The script creates private keys outside the repository, sets the function secrets and deploys the push function. It does not execute database SQL. Open `$HOME\.lifeline-setup\activate.private.sql` locally and run its contents in the [Supabase SQL editor](https://supabase.com/dashboard/project/rdpixosnvhxsbhrczmna/sql/new). This covers steps 1 and 3. Complete steps 2 and 4 below. Never share that file or commit it.

To check local prerequisites without deployment, run `.\tools\setup-backend.ps1 -CheckOnly`. If PowerShell blocks scripts, use the manual steps below.

## 1. Enable confirmation dates

Run [the availability migration](supabase/migrations/202612270001_availability.sql) in the [SQL editor](https://supabase.com/dashboard/project/rdpixosnvhxsbhrczmna/sql/new). Existing donors start without a confirmation date. Click **Confirm availability** on a donor dashboard. Check a second browser after refreshing the donor list. Pausing clears the stamp. Listings older than seven days are labelled, not automatically removed.

## 2. Set authentication URLs

In [URL Configuration](https://supabase.com/dashboard/project/rdpixosnvhxsbhrczmna/auth/url-configuration), set Site URL and the default redirect to `https://salimsrt636-stack.github.io/lifeline/`. Remove the retired Netlify redirect. Allow the same homepage with the signup query values `?next=donor`, `?next=request`, `?next=both`, `?next=dashboard`, `?next=post`, `?next=manage`, `?next=sos`, `?next=map` and `?next=journey` and the shared listing pattern `?request=*`. Keep the default Supabase confirmation link in the email templates. Test a new signup and a fresh recovery email.

## 3. Enable background push

If you have existing VAPID keys or a webhook, reuse that configuration instead of rotating keys or creating a second webhook. Otherwise run these commands in PowerShell from the project directory using a current Node.js installation.

```powershell
npx supabase login
node tools/prepare-push.mjs
npx supabase secrets set --env-file "$HOME\.lifeline-setup\push.env" --project-ref rdpixosnvhxsbhrczmna
npx supabase functions deploy push-inbox --project-ref rdpixosnvhxsbhrczmna --no-verify-jwt
notepad "$HOME\.lifeline-setup\push-hook.private.sql"
```

Run the contents of that private SQL file in the project's SQL editor. It installs one inbox INSERT trigger using pg_net and Supabase Vault. The publicly readable GET endpoint returns only the public VAPID key. A private hook header authorizes delivery. Never share the generated files, screenshots of their contents, or login tokens. Keep the files in your home folder and outside Git. Repeating the generator reuses the existing keys.

## 4. Verify using two accounts

1. Sign in to the dashboard over HTTPS. On iPhone, install Lifeline on the Home Screen and open it there. If you enabled open-page alerts during setup, turn them off first.
2. Choose **Enable device alerts**. Grant permission, then close the app.
3. Have a consenting second account send an offer for a test request. Confirm one generic notification appears, opens the dashboard inbox, and exposes no personal details.
4. Disable alerts and repeat. Check Supabase function logs if no alert arrives. Do not post a real emergency to test push. Delete the test listing when done.
