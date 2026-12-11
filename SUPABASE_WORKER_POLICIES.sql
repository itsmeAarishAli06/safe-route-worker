-- SafeRoute Worker Portal policies for the existing public schema.
-- Run as the project database owner after reviewing the existing policies.
--
-- Shared-project warning:
-- RLS policies are additive. Existing permissive policies can widen access.
-- This file adds worker-scoped restrictive policies while allowing existing
-- non-worker policies to continue. Confirm Reporter/Admin policies exist
-- before enabling RLS on their shared tables.
--
-- Assumptions: table/column names and types match the supplied ERD; assignment
-- statuses use the lowercase values in assignments.status; report-photos
-- already exists and is private. This script does not create Auth users.
-- If another auth.users trigger already creates profiles, merge the profile
-- logic below into that trigger instead of keeping two profile triggers.

BEGIN;

DO $check_bucket$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'report-photos'
      AND public IS FALSE
  ) THEN
    RAISE EXCEPTION 'Create or verify the private Storage bucket report-photos before applying worker policies.';
  END IF;
END;
$check_bucket$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS worker_department text;

DO $worker_department_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_worker_department_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_worker_department_check
      CHECK (
        worker_department IS NULL
        OR worker_department IN (
          'Drainage and Flooding',
          'Roads and Potholes',
          'Traffic Engineering',
          'Public Works and Utilities',
          'Power'
        )
      );
  END IF;
END;
$worker_department_constraint$;

CREATE OR REPLACE FUNCTION public.saferoute_create_profile_from_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  requested_role text := lower(COALESCE(NEW.raw_user_meta_data ->> 'requested_role', 'reporter'));
  profile_name text := NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), '');
  profile_phone text := COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), ''), '');
  requested_department text := NEW.raw_user_meta_data ->> 'worker_department';
  profile_role text := CASE WHEN requested_role = 'worker' THEN 'worker' ELSE 'reporter' END;
  profile_department text := CASE
    WHEN requested_role = 'worker'
      AND requested_department IN (
        'Drainage and Flooding',
        'Roads and Potholes',
        'Traffic Engineering',
        'Public Works and Utilities',
        'Power'
      )
    THEN requested_department
    ELSE NULL
  END;
BEGIN
  IF profile_role = 'worker' AND profile_department IS NULL THEN
    RAISE EXCEPTION 'A valid worker department is required.'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.profiles (id, full_name, phone, role, worker_department)
  VALUES (
    NEW.id,
    COALESCE(profile_name, NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), 'Worker'),
    profile_phone,
    profile_role,
    profile_department
  )
  ON CONFLICT (id) DO UPDATE
  SET full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
      phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone),
      worker_department = CASE
        WHEN EXCLUDED.role = 'worker'
          AND EXCLUDED.worker_department IS NOT NULL
          AND public.profiles.role IN ('reporter', 'worker')
        THEN EXCLUDED.worker_department
        ELSE public.profiles.worker_department
      END,
      role = CASE
        WHEN EXCLUDED.role = 'worker' AND public.profiles.role = 'reporter' THEN 'worker'
        ELSE public.profiles.role
      END;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.saferoute_create_profile_from_auth_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saferoute_create_profile_from_auth_user() TO supabase_auth_admin;
DROP TRIGGER IF EXISTS zz_saferoute_profile_from_auth ON auth.users;
CREATE TRIGGER zz_saferoute_profile_from_auth
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.saferoute_create_profile_from_auth_user();

ALTER TABLE public.report_messages
  ADD COLUMN IF NOT EXISTS assignment_id text;
ALTER TABLE public.report_photos
  ADD COLUMN IF NOT EXISTS assignment_id text,
  ADD COLUMN IF NOT EXISTS photo_phase text;

ALTER TABLE public.report_messages
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.report_photos
  ALTER COLUMN id SET DEFAULT gen_random_uuid();

CREATE INDEX IF NOT EXISTS assignments_worker_due_date_idx
  ON public.assignments (worker_id, due_date);
CREATE INDEX IF NOT EXISTS report_messages_worker_activity_idx
  ON public.report_messages (report_id, sender_id, assignment_id, created_at);
CREATE INDEX IF NOT EXISTS report_photos_assignment_sort_idx
  ON public.report_photos (report_id, assignment_id, sort_order);

DO $foreign_keys$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.report_messages'::regclass
      AND conname = 'report_messages_assignment_id_fkey'
  ) THEN
    ALTER TABLE public.report_messages
      ADD CONSTRAINT report_messages_assignment_id_fkey
      FOREIGN KEY (assignment_id) REFERENCES public.assignments(id) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.report_photos'::regclass
      AND conname = 'report_photos_assignment_id_fkey'
  ) THEN
    ALTER TABLE public.report_photos
      ADD CONSTRAINT report_photos_assignment_id_fkey
      FOREIGN KEY (assignment_id) REFERENCES public.assignments(id) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.report_photos'::regclass
      AND conname = 'report_photos_photo_phase_check'
  ) THEN
    ALTER TABLE public.report_photos
      ADD CONSTRAINT report_photos_photo_phase_check
      CHECK (photo_phase IS NULL OR photo_phase IN ('report', 'before', 'after')) NOT VALID;
  END IF;
END;
$foreign_keys$;

CREATE OR REPLACE FUNCTION public.saferoute_is_current_worker()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = 'worker'
  );
$function$;

REVOKE ALL ON FUNCTION public.saferoute_is_current_worker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.saferoute_is_current_worker() TO authenticated;

CREATE OR REPLACE FUNCTION public.saferoute_guard_worker_assignment_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF (SELECT public.saferoute_is_current_worker()) THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.report_id IS DISTINCT FROM OLD.report_id
      OR NEW.worker_id IS DISTINCT FROM OLD.worker_id
      OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
      OR NEW.due_date IS DISTINCT FROM OLD.due_date
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Workers cannot change assignment ownership or scheduling fields.';
    END IF;

    IF NOT (
      (OLD.status = 'assigned' AND NEW.status IN ('accepted', 'flagged'))
      OR (OLD.status = 'accepted' AND NEW.status IN ('in_progress', 'blocked', 'flagged'))
      OR (OLD.status = 'in_progress' AND NEW.status IN ('blocked', 'flagged', 'submitted_for_resolution'))
      OR (OLD.status = 'blocked' AND NEW.status IN ('in_progress', 'flagged'))
    ) THEN
      RAISE EXCEPTION 'This worker assignment status transition is not allowed.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.saferoute_guard_worker_assignment_update() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS saferoute_guard_worker_assignment_update ON public.assignments;
CREATE TRIGGER saferoute_guard_worker_assignment_update
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.saferoute_guard_worker_assignment_update();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_photos ENABLE ROW LEVEL SECURITY;

GRANT SELECT (id, full_name, phone, role, worker_department) ON public.profiles TO authenticated;
GRANT SELECT ON public.assignments TO authenticated;
GRANT SELECT (
  id, title, category, description, address, directions, priority, status,
  created_at, updated_at, latitude, longitude, affects_traffic, injury_reported
) ON public.reports TO authenticated;
GRANT UPDATE (status, updated_at) ON public.assignments TO authenticated;
GRANT SELECT, INSERT ON public.report_messages TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.report_photos TO authenticated;
GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;

DROP POLICY IF EXISTS saferoute_worker_read_own_profile ON public.profiles;
CREATE POLICY saferoute_worker_read_own_profile
  ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT public.saferoute_is_current_worker()) AND id = (SELECT auth.uid()));
DROP POLICY IF EXISTS saferoute_worker_scope_profile_read ON public.profiles;
CREATE POLICY saferoute_worker_scope_profile_read
  ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()) OR id = (SELECT auth.uid()));
DROP POLICY IF EXISTS saferoute_worker_no_profile_insert ON public.profiles;
CREATE POLICY saferoute_worker_no_profile_insert
  ON public.profiles AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_profile_update ON public.profiles;
CREATE POLICY saferoute_worker_no_profile_update
  ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()))
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_profile_delete ON public.profiles;
CREATE POLICY saferoute_worker_no_profile_delete
  ON public.profiles AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()));

DROP POLICY IF EXISTS saferoute_worker_read_own_assignments ON public.assignments;
CREATE POLICY saferoute_worker_read_own_assignments
  ON public.assignments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT public.saferoute_is_current_worker()) AND worker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS saferoute_worker_scope_assignment_read ON public.assignments;
CREATE POLICY saferoute_worker_scope_assignment_read
  ON public.assignments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()) OR worker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS saferoute_worker_update_own_assignment_status ON public.assignments;
CREATE POLICY saferoute_worker_update_own_assignment_status
  ON public.assignments AS PERMISSIVE FOR UPDATE TO authenticated
  USING (
    (SELECT public.saferoute_is_current_worker())
    AND worker_id = (SELECT auth.uid())
    AND status IN ('assigned', 'accepted', 'in_progress', 'blocked')
  )
  WITH CHECK (
    (SELECT public.saferoute_is_current_worker())
    AND worker_id = (SELECT auth.uid())
    AND status IN ('accepted', 'in_progress', 'blocked', 'flagged', 'submitted_for_resolution')
  );
DROP POLICY IF EXISTS saferoute_worker_scope_assignment_update ON public.assignments;
CREATE POLICY saferoute_worker_scope_assignment_update
  ON public.assignments AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      worker_id = (SELECT auth.uid())
      AND status IN ('assigned', 'accepted', 'in_progress', 'blocked')
    )
  )
  WITH CHECK (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      worker_id = (SELECT auth.uid())
      AND status IN ('accepted', 'in_progress', 'blocked', 'flagged', 'submitted_for_resolution')
    )
  );
DROP POLICY IF EXISTS saferoute_worker_no_assignment_insert ON public.assignments;
CREATE POLICY saferoute_worker_no_assignment_insert
  ON public.assignments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_assignment_delete ON public.assignments;
CREATE POLICY saferoute_worker_no_assignment_delete
  ON public.assignments AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()));

DROP POLICY IF EXISTS saferoute_worker_read_assigned_reports ON public.reports;
CREATE POLICY saferoute_worker_read_assigned_reports
  ON public.reports AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    (SELECT public.saferoute_is_current_worker())
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = reports.id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_report_read ON public.reports;
CREATE POLICY saferoute_worker_scope_report_read
  ON public.reports AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = reports.id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_no_report_insert ON public.reports;
CREATE POLICY saferoute_worker_no_report_insert
  ON public.reports AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_report_update ON public.reports;
CREATE POLICY saferoute_worker_no_report_update
  ON public.reports AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()))
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_report_delete ON public.reports;
CREATE POLICY saferoute_worker_no_report_delete
  ON public.reports AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()));

DROP POLICY IF EXISTS saferoute_worker_read_own_internal_messages ON public.report_messages;
CREATE POLICY saferoute_worker_read_own_internal_messages
  ON public.report_messages AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    (SELECT public.saferoute_is_current_worker())
    AND is_internal IS TRUE
    AND sender_id = (SELECT auth.uid())
    AND sender_role = 'worker'
    AND assignment_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.id = report_messages.assignment_id
        AND a.report_id = report_messages.report_id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_internal_message_read ON public.report_messages;
CREATE POLICY saferoute_worker_scope_internal_message_read
  ON public.report_messages AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      is_internal IS TRUE
      AND sender_id = (SELECT auth.uid())
      AND sender_role = 'worker'
      AND assignment_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.id = report_messages.assignment_id
          AND a.report_id = report_messages.report_id
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_insert_own_internal_messages ON public.report_messages;
CREATE POLICY saferoute_worker_insert_own_internal_messages
  ON public.report_messages AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.saferoute_is_current_worker())
    AND is_internal IS TRUE
    AND sender_id = (SELECT auth.uid())
    AND sender_role = 'worker'
    AND assignment_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.id = report_messages.assignment_id
        AND a.report_id = report_messages.report_id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_internal_message_insert ON public.report_messages;
CREATE POLICY saferoute_worker_scope_internal_message_insert
  ON public.report_messages AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      is_internal IS TRUE
      AND sender_id = (SELECT auth.uid())
      AND sender_role = 'worker'
      AND assignment_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.id = report_messages.assignment_id
          AND a.report_id = report_messages.report_id
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_no_message_update ON public.report_messages;
CREATE POLICY saferoute_worker_no_message_update
  ON public.report_messages AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()))
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));
DROP POLICY IF EXISTS saferoute_worker_no_message_delete ON public.report_messages;
CREATE POLICY saferoute_worker_no_message_delete
  ON public.report_messages AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()));

DROP POLICY IF EXISTS saferoute_worker_read_assigned_photos ON public.report_photos;
CREATE POLICY saferoute_worker_read_assigned_photos
  ON public.report_photos AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    (SELECT public.saferoute_is_current_worker())
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = report_photos.report_id
        AND a.worker_id = (SELECT auth.uid())
        AND (
          (report_photos.assignment_id IS NULL AND COALESCE(report_photos.photo_phase, 'report') = 'report')
          OR report_photos.assignment_id = a.id
        )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_photo_read ON public.report_photos;
CREATE POLICY saferoute_worker_scope_photo_read
  ON public.report_photos AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = report_photos.report_id
        AND a.worker_id = (SELECT auth.uid())
        AND (
          (report_photos.assignment_id IS NULL AND COALESCE(report_photos.photo_phase, 'report') = 'report')
          OR report_photos.assignment_id = a.id
        )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_insert_own_evidence ON public.report_photos;
CREATE POLICY saferoute_worker_insert_own_evidence
  ON public.report_photos AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.saferoute_is_current_worker())
    AND uploaded_by = (SELECT auth.uid())
    AND assignment_id IS NOT NULL
    AND photo_phase IN ('before', 'after')
    AND split_part(storage_path, '/', 1) = 'worker-evidence'
    AND split_part(storage_path, '/', 2) = report_id
    AND split_part(storage_path, '/', 3) = assignment_id
    AND split_part(storage_path, '/', 4) = photo_phase
    AND split_part(storage_path, '/', 5) <> ''
    AND split_part(storage_path, '/', 6) = ''
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.id = report_photos.assignment_id
        AND a.report_id = report_photos.report_id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_photo_insert ON public.report_photos;
CREATE POLICY saferoute_worker_scope_photo_insert
  ON public.report_photos AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      uploaded_by = (SELECT auth.uid())
      AND assignment_id IS NOT NULL
      AND photo_phase IN ('before', 'after')
      AND split_part(storage_path, '/', 1) = 'worker-evidence'
      AND split_part(storage_path, '/', 2) = report_id
      AND split_part(storage_path, '/', 3) = assignment_id
      AND split_part(storage_path, '/', 4) = photo_phase
      AND split_part(storage_path, '/', 5) <> ''
      AND split_part(storage_path, '/', 6) = ''
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.id = report_photos.assignment_id
          AND a.report_id = report_photos.report_id
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_delete_own_evidence ON public.report_photos;
CREATE POLICY saferoute_worker_delete_own_evidence
  ON public.report_photos AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    (SELECT public.saferoute_is_current_worker())
    AND uploaded_by = (SELECT auth.uid())
    AND assignment_id IS NOT NULL
    AND photo_phase IN ('before', 'after')
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.id = report_photos.assignment_id
        AND a.report_id = report_photos.report_id
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_photo_delete ON public.report_photos;
CREATE POLICY saferoute_worker_scope_photo_delete
  ON public.report_photos AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      uploaded_by = (SELECT auth.uid())
      AND assignment_id IS NOT NULL
      AND photo_phase IN ('before', 'after')
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.id = report_photos.assignment_id
          AND a.report_id = report_photos.report_id
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_no_photo_update ON public.report_photos;
CREATE POLICY saferoute_worker_no_photo_update
  ON public.report_photos AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT public.saferoute_is_current_worker()))
  WITH CHECK (NOT (SELECT public.saferoute_is_current_worker()));

DROP POLICY IF EXISTS saferoute_worker_read_assigned_storage_objects ON storage.objects;
CREATE POLICY saferoute_worker_read_assigned_storage_objects
  ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND (SELECT public.saferoute_is_current_worker())
    AND EXISTS (
      SELECT 1
      FROM public.report_photos AS rp
      JOIN public.assignments AS a ON a.report_id = rp.report_id
      WHERE rp.storage_path = storage.objects.name
        AND a.worker_id = (SELECT auth.uid())
        AND (
          (rp.assignment_id IS NULL AND COALESCE(rp.photo_phase, 'report') = 'report')
          OR rp.assignment_id = a.id
        )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_storage_read ON storage.objects;
CREATE POLICY saferoute_worker_scope_storage_read
  ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      bucket_id = 'report-photos'
      AND EXISTS (
        SELECT 1
        FROM public.report_photos AS rp
        JOIN public.assignments AS a ON a.report_id = rp.report_id
        WHERE rp.storage_path = storage.objects.name
          AND a.worker_id = (SELECT auth.uid())
          AND (
            (rp.assignment_id IS NULL AND COALESCE(rp.photo_phase, 'report') = 'report')
            OR rp.assignment_id = a.id
          )
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_insert_assigned_storage_objects ON storage.objects;
CREATE POLICY saferoute_worker_insert_assigned_storage_objects
  ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'report-photos'
    AND (SELECT public.saferoute_is_current_worker())
    AND split_part(name, '/', 1) = 'worker-evidence'
    AND split_part(name, '/', 4) IN ('before', 'after')
    AND split_part(name, '/', 5) <> ''
    AND split_part(name, '/', 6) = ''
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = split_part(name, '/', 2)
        AND a.id = split_part(name, '/', 3)
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_storage_insert ON storage.objects;
CREATE POLICY saferoute_worker_scope_storage_insert
  ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      bucket_id = 'report-photos'
      AND split_part(name, '/', 1) = 'worker-evidence'
      AND split_part(name, '/', 4) IN ('before', 'after')
      AND split_part(name, '/', 5) <> ''
      AND split_part(name, '/', 6) = ''
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.report_id = split_part(name, '/', 2)
          AND a.id = split_part(name, '/', 3)
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS saferoute_worker_delete_assigned_storage_objects ON storage.objects;
CREATE POLICY saferoute_worker_delete_assigned_storage_objects
  ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND (SELECT public.saferoute_is_current_worker())
    AND split_part(name, '/', 1) = 'worker-evidence'
    AND split_part(name, '/', 4) IN ('before', 'after')
    AND split_part(name, '/', 5) <> ''
    AND split_part(name, '/', 6) = ''
    AND EXISTS (
      SELECT 1 FROM public.assignments AS a
      WHERE a.report_id = split_part(name, '/', 2)
        AND a.id = split_part(name, '/', 3)
        AND a.worker_id = (SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS saferoute_worker_scope_storage_delete ON storage.objects;
CREATE POLICY saferoute_worker_scope_storage_delete
  ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    NOT (SELECT public.saferoute_is_current_worker())
    OR (
      bucket_id = 'report-photos'
      AND split_part(name, '/', 1) = 'worker-evidence'
      AND split_part(name, '/', 4) IN ('before', 'after')
      AND split_part(name, '/', 5) <> ''
      AND split_part(name, '/', 6) = ''
      AND EXISTS (
        SELECT 1 FROM public.assignments AS a
        WHERE a.report_id = split_part(name, '/', 2)
          AND a.id = split_part(name, '/', 3)
          AND a.worker_id = (SELECT auth.uid())
      )
    )
  );

COMMIT;

-- After applying:
-- 1. Confirm all existing Reporter/Admin policies still work; this shared
--    project needs role-specific policies for every portal.
-- 2. Audit existing grants and policies. Table grants and permissive policies
--    can expose more than this worker-specific policy set intends.
-- 3. Confirm authenticated workers can read assignments and only assigned
--    reports, add internal messages, and upload/sign their evidence.
-- 4. Confirm other roles cannot read internal worker messages or worker
--    evidence unless their own policies explicitly allow it.
