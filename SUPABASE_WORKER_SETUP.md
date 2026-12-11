# Worker Portal Supabase setup

## Local configuration

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` to the team's Supabase project URL.
3. Set `VITE_SUPABASE_ANON_KEY` to the project's publishable/anon key. `VITE_SUPABASE_PUBLISHABLE_KEY` is also accepted.
4. Set `VITE_SUPABASE_STORAGE_BUCKET` to the actual private bucket name created by the team.
5. Restart Vite after editing environment variables.

Only the publishable/anon key belongs in this browser app. Never put a `service_role` or other secret key in a `VITE_` variable, source file, or browser bundle. `.env.local` is ignored by Git.

Without both the Supabase URL and publishable/anon key, the existing browser-local preview remains available. With Supabase configured, the app uses Supabase Auth, verifies `profiles.role = 'worker'`, and loads only rows matching the signed-in profile's `worker_id`.

## Current ERD mapping

- Worker identity comes from `auth.users.id` and its matching `profiles.id`.
- Worker registration saves a selected work area in `profiles.worker_department`; account authorization remains `profiles.role = 'worker'`.
- Assignments come from `assignments`, joined to `reports`; report contact fields are not selected.
- The assignment detail map uses stored report coordinates when available. Otherwise, it requests one approximate address match from OpenStreetMap's Nominatim service; the address is sent to that service. For production or higher traffic, geocode on a managed backend and save coordinates rather than relying on the public Nominatim endpoint. Directions open externally.
- Worker progress, flags, blockers, and completion notes are written to `report_messages` with `is_internal = true`.
- Worker state changes update `assignments.status`; this app deliberately does not update `reports.status` or write public `report_status_updates`. Admin review and report closure remain outside the Worker Portal.
- Before/after files are stored under `worker-evidence/{report_id}/{assignment_id}/{before|after}/...`; metadata is recorded in `report_photos`. Signed URLs expire after one hour.
- The app maps database status values (`assigned`, `accepted`, `in_progress`, `blocked`, `flagged`, `submitted_for_resolution`, `completed`, `cancelled`) to worker-facing labels. Worker actions write only the database's lowercase transition values; admin completion remains `completed`.

## Required backend setup before using real accounts

The ERD is a table/relationship diagram, not a deployable schema or security configuration. The team must provide:

- RLS enabled on `profiles`, `assignments`, `reports`, `report_messages`, and `report_photos`, with policies scoped to the signed-in worker and their assignments. Workers must only read their own profile and assigned work; internal messages must remain inaccessible to reporter-facing/public clients.
- Assignment update policies/constraints that allow only the worker workflow and prevent workers from changing `reports.status`, closing reports, changing assignment ownership, or assigning work.
- A private Storage bucket and policies for the evidence path convention above; allow read/write only for workers assigned to the matching assignment. Confirm size/type limits.
- Confirmed status and priority vocabularies and `NOT NULL`/default/trigger behavior for timestamps, status, and due dates.
- Worker self-registration enabled in Supabase Auth, with the profile trigger from the SQL script installed and matching `profiles` rows verified.

### Worker account provisioning

The Worker Portal provides `/register` for self-registration as a **Worker only**. Workers select one work area—Drainage and Flooding, Roads and Potholes, Traffic Engineering, Public Works and Utilities, or Power. Supabase Auth creates the Auth user, and the auth trigger in the SQL script creates a matching `profiles` row with the selected `worker_department`. The trigger maps only `requested_role = 'worker'` to the worker account role; other values become `reporter`, so users cannot select or grant themselves the admin role. Enable email confirmation (and the project's preferred anti-abuse controls) in Supabase Auth settings.

After registration, an administrator assigns work by creating an `assignments` row whose `worker_id` is the new Auth user's UUID. Workers cannot assign work to themselves. If an auth trigger already creates profiles, merge the script's profile logic into the existing trigger rather than running competing triggers. Do not expose a service-role key in the browser. Admin account creation remains a project-owner/admin operation.

When an account was already created as a reporter, rerun `SUPABASE_WORKER_REGISTRATION.sql`. Its backfill updates matching Auth users whose `raw_user_meta_data.requested_role` is `worker` to `role = 'worker'` and restores the selected worker department. The signup trigger also enforces the same mapping for future registrations.

For registration and the `profiles.worker_department` column only, send the admin [`SUPABASE_WORKER_REGISTRATION.sql`](./SUPABASE_WORKER_REGISTRATION.sql). It backfills profiles for existing Auth users who registered for Worker access and saves their selected department when available. It changes no assignment, report, message, or photo data. Review existing `auth.users` triggers before applying so profile creation is not duplicated.

### Worker SQL script

[`SUPABASE_WORKER_POLICIES.sql`](./SUPABASE_WORKER_POLICIES.sql) is an incremental worker-policy baseline. It adds `assignment_id` to worker messages and photos, adds `photo_phase` to photos, adds worker-scoped RLS policies and grants, restricts worker assignment status transitions, and defines private-bucket object policies for `report-photos`.

For a project where this baseline is already installed, [`SUPABASE_WORKER_STATUS_ALIGNMENT.sql`](./SUPABASE_WORKER_STATUS_ALIGNMENT.sql) updates only the worker assignment-update trigger and its two worker policies to use the database's lowercase status values. It does not change grants, RLS enablement, or Reporter/Admin policies. It requires the baseline helper and assignment RLS to already exist.

Before running it in the Supabase SQL Editor:

1. Review the existing `pg_policies`, Auth triggers, and grants for the shared tables. Permissive policies combine with `OR`; another broad policy can widen access. In particular, check for table-wide `SELECT` grants on `reports`, because column grants alone do not revoke an existing table-wide grant to contact fields.
2. Coordinate with Reporter/Admin teammates. RLS is enabled on shared tables, so those portals need their own policies before this is applied in production.
3. Confirm the private Storage bucket is named `report-photos`. If it has another name, update the SQL policy bucket IDs and `.env.local` consistently.
4. Run in a development/staging project first, then test with an actual worker account.

The script does not create Auth accounts or alter report statuses, and it does not replace Reporter/Admin policies. It does install an `auth.users` trigger to create the profile for sign-ups. Review it against existing auth triggers, the team's complete schema, and current permissions before applying.

## Schema gaps to consider

- `report_messages` has no structured event kind or blocker/flag/completion columns. This implementation keeps the event details in a recognizable private message format; a dedicated assignment-event table or structured columns would be safer to query and report on.
- `report_photos` has no evidence phase or assignment relation in the original ERD. The SQL script adds `photo_phase` and `assignment_id` so worker evidence can be isolated to its assignment. Existing original report photos can keep both fields null.
- The ERD does not define Storage buckets/policies, RLS policies, status/priority constraints, or atomic multi-table worker operations. A database RPC/transaction for status + internal message + evidence metadata would prevent partial completion writes.
- `assignments` has individual `worker_id` but no team/crew relation. The portal therefore shows work assigned to the signed-in worker, not a team roster.
- If original report photos and worker evidence live in different Storage buckets, add a bucket identifier to `report_photos` and update the app; the current client expects one configured bucket.

The app's Supabase Auth health endpoint was reachable, but authenticated worker access and uploads still require verification with a provisioned account and the team's final grants, RLS, and Storage policies. Supabase errors are surfaced in the portal rather than replaced with mock success.
