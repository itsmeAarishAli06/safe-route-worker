-- Align the existing Worker Portal assignment-update policies with the
-- lowercase status values enforced by public.assignments.status.
-- This does not enable/disable RLS, change grants, or replace other roles' policies.
-- Requires saferoute_is_current_worker() from SUPABASE_WORKER_POLICIES.sql.

BEGIN;

DO $check_worker_helper$
BEGIN
  IF to_regprocedure('public.saferoute_is_current_worker()') IS NULL THEN
    RAISE EXCEPTION 'Apply the worker policy baseline first; saferoute_is_current_worker() is missing.';
  END IF;

  IF NOT (
    SELECT c.relrowsecurity
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'assignments'
  ) THEN
    RAISE EXCEPTION 'Row-level security must already be enabled on public.assignments. Review shared-portal policies before enabling it.';
  END IF;
END;
$check_worker_helper$;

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

REVOKE ALL ON FUNCTION public.saferoute_guard_worker_assignment_update()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS saferoute_guard_worker_assignment_update ON public.assignments;
CREATE TRIGGER saferoute_guard_worker_assignment_update
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.saferoute_guard_worker_assignment_update();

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

COMMIT;
