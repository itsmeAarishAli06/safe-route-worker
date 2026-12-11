-- Minimal migration for Worker Portal self-registration.
-- Adds only profiles.worker_department and updates the Auth-to-profile signup
-- trigger used by this portal. Review existing auth.users triggers first.

BEGIN;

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

GRANT SELECT (id, full_name, phone, role, worker_department)
  ON public.profiles TO authenticated;

INSERT INTO public.profiles (id, full_name, phone, role, worker_department)
SELECT
  auth_user.id,
  COALESCE(
    NULLIF(btrim(auth_user.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(split_part(COALESCE(auth_user.email, ''), '@', 1), ''),
    'Worker'
  ),
  COALESCE(NULLIF(btrim(auth_user.raw_user_meta_data ->> 'phone'), ''), ''),
  'worker',
  CASE
    WHEN auth_user.raw_user_meta_data ->> 'worker_department' IN (
      'Drainage and Flooding',
      'Roads and Potholes',
      'Traffic Engineering',
      'Public Works and Utilities',
      'Power'
    )
    THEN auth_user.raw_user_meta_data ->> 'worker_department'
    ELSE NULL
  END
FROM auth.users AS auth_user
WHERE auth_user.raw_user_meta_data ->> 'requested_role' = 'worker'
ON CONFLICT (id) DO UPDATE
SET full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
    phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone),
    worker_department = CASE
      WHEN EXCLUDED.role = 'worker' AND EXCLUDED.worker_department IS NOT NULL
        AND public.profiles.role IN ('reporter', 'worker')
      THEN EXCLUDED.worker_department
      ELSE public.profiles.worker_department
    END,
    role = CASE
      WHEN EXCLUDED.role = 'worker' AND public.profiles.role = 'reporter' THEN 'worker'
      ELSE public.profiles.role
    END;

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
        WHEN EXCLUDED.role = 'worker' AND EXCLUDED.worker_department IS NOT NULL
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

REVOKE ALL ON FUNCTION public.saferoute_create_profile_from_auth_user()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saferoute_create_profile_from_auth_user()
  TO supabase_auth_admin;

DROP TRIGGER IF EXISTS zz_saferoute_profile_from_auth ON auth.users;
CREATE TRIGGER zz_saferoute_profile_from_auth
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.saferoute_create_profile_from_auth_user();

COMMIT;
