# Community dashboard

Apply the baseline dashboard, response, peer, donor permissions and availability SQL first. Then apply `supabase/migrations/202612300001_community.sql` and `supabase/community-schedule.sql` in that order. The second script enables pg_cron and replaces the existing lifeline-peer-minute schedule. It can notify real opted-in volunteers. If reinstalling peer.sql, reapply both scripts afterwards.

## Requesters

Open an emergency request and visit Dashboard. Automatic in-app alerts pause when the accepted count reaches the requested unit count or when all units have been recorded. These are separate counters. Volunteers and units are never added together. The requester records actual units and uses Mark fulfilled to close the request. Use Find backup donors when more commitments are needed. The override ends on the next acceptance, a units update or End backup search. Automatic matching continues if the target is still unmet.

Normal alert rounds use 5, 15 and 30 recipients cumulatively at 0, 5 and 10 minutes. Withdrawals immediately retry at the widest radius. While replacements are needed additional rounds can contact up to five new volunteers per five minutes after the initial budget. A request never alerts the same account twice through this system. Delivery counts mean inbox entries, not guaranteed device delivery. City email alerts are separate.

## Volunteers

On the dashboard choose I'm on the way to share status without sharing GPS. Withdrawing an accepted offer closes its private chat and notifies the requester. Calendar windows limit automatic and group in-app SOS invitations while upcoming or active windows exist. They do not switch on availability or restrict unrelated emails. Reminders use the local time selected on your device and are stored as UTC instants. Check eligibility with a blood centre.

## Communities and recognition

Create a group, privately share its invitation code and have members join. Only the owner can see or rotate the code. Group alerts require individual opt-in and matching blood group, and can span cities. Membership lists are private. A requester can send an active SOS to a joined group from the progress card.

Badges count distinct requests with both donor and recipient confirmation. Download the SVG certificate from the dashboard. It is a community thank-you, not medical proof or a record of units received.

## Checks

Run `npm test` locally. All database tests use an isolated database. Check cron.job_run_details for successful runs of lifeline-peer-minute. Browser push additionally needs a configured push webhook, permission and a subscribed device.

## My donor space

After the community migration, apply `supabase/migrations/202612310001_donor_tools.sql`. Existing reminder scheduling covers donor check-ins. A donor chooses the check-in time. The diary and countdown never determine eligibility.

The downloadable PNG includes the public donor name, city, blood group, membership reference and peer-confirmed donation count. The QR links to the public profile, including any phone shared there. Downloaded copies can outlast profile changes.

Health diary entries are stored in Supabase under the account owner's row access policy. They are fetched when the diary opens. This is not end-to-end encryption. Avoid sensitive entries on a shared device. Impact counts distinct confirmed requests and requester accounts. A recipient can send one private thank-you per jointly confirmed offer.

Family invitations expire after 24 hours and connect two accounts once. Verify the contact before sharing a phone number. Either account can end the connection. SOS support messages require the receiving contact to opt in and the requester to send an existing emergency request explicitly. The alert includes a link to its public listing and is independent of blood compatibility and donor calendar windows.
