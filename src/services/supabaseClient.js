import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY
  || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
)?.trim();

export const supabaseConfigError = Boolean(supabaseUrl) !== Boolean(supabaseKey)
  ? "Supabase configuration is incomplete. Set both VITE_SUPABASE_URL and a publishable/anon key."
  : "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);
export const storageBucket = import.meta.env.VITE_SUPABASE_STORAGE_BUCKET?.trim() || "";

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

