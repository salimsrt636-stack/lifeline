# Lifeline · Two-account demo

**Opening line**

“When a family asks for blood, they need to know who has responded and whether anyone is on the way. Lifeline lets the requester and volunteers coordinate without posting private contact details.”

## Before the event

1. Use a separate test Supabase project with two test logins and inboxes you control. Never send practice SOS alerts to real donors. Configure the browser key and email functions using [the setup guide](README.md).
2. Apply `supabase-schema.sql`, then `supabase/dashboard.sql`, then `supabase/response.sql`. Enable pg_cron first if you want the scheduled cleanup of expired journey points.
3. Run `npm.cmd test` and `npm.cmd start`. Open the printed address in two separate browser profiles. Use a deployed HTTPS test site if you want to scan the QR on another device.
4. Sign in as the requester in one profile. In the other, register a volunteer with a test alias, a city, a blood group and matching email alerts enabled. Keep the volunteer available. Use a simulated browser location for the journey rehearsal. Test the internet connection and the facility search before presenting.

## Three-minute walkthrough

| Time | What to show |
| --- | --- |
| 0:00 | Ask the assistant “Find O+ donors near me”. Open Smart Match. Explain the difference between a potential match and hospital confirmation. |
| 0:25 | As requester, open SOS. Use the test volunteer's city and group, a clearly fictional test hospital and one unit. Confirm publication. |
| 0:50 | Open the requester dashboard. Explain that email attempts, offers and acceptances are separate. Use the map link to publish a test hospital pin in the isolated project. |
| 1:15 | As the volunteer, open the shared request and offer help. Refresh the requester dashboard and accept. |
| 1:45 | In both profiles open Journey. As the volunteer choose Share my journey. As the requester choose View position when it appears. Stop sharing and show the position disappearing. |
| 2:20 | Mark the request fulfilled. Show the demand chart, request status and the public QR card. A fulfilled request does not automatically create a donation. |
| 2:50 | Close with the privacy controls, which features need a network connection and which partners would be needed to confirm real inventory. |

If email fails, use the shared request link in the other browser. If location is denied, show the offer status and explain that tracking requires consent. Do not present test numbers as real impact.
