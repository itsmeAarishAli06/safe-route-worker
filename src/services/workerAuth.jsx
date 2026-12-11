import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { isSupabaseConfigured, supabase, supabaseConfigError } from "./supabaseClient.js";

const WorkerAuthContext = createContext(null);

async function loadProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, worker_department")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw new Error(`Could not load your worker profile: ${error.message}`);
  if (!data) throw new Error("Your signed-in account does not have a SafeRoute profile.");
  if (data.role !== "worker") {
    throw new Error("This portal is restricted to worker accounts. Contact an administrator if this is unexpected.");
  }
  return data;
}

export function WorkerAuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [profileError, setProfileError] = useState(supabaseConfigError);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setProfileError(`Could not restore your sign-in: ${error.message}`);
      setSession(data.session);
      setAuthLoading(false);
    }).catch((error) => {
      if (!active) return;
      setProfileError(error instanceof Error ? `Could not restore your sign-in: ${error.message}` : "Could not restore your sign-in.");
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setProfile(null);
      setProfileError("");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user?.id) {
      setProfile(null);
      return undefined;
    }

    let active = true;
    setAuthLoading(true);
    loadProfile(session.user.id)
      .then((nextProfile) => {
        if (active) {
          setProfile(nextProfile);
          setProfileError("");
        }
      })
      .catch((error) => {
        if (active) {
          setProfile(null);
          setProfileError(error instanceof Error ? error.message : "Could not verify the worker profile.");
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session]);

  async function signIn(email, password) {
    if (!isSupabaseConfigured) throw new Error("Supabase is not configured. Add the project URL and publishable/anon key to .env.local.");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`Sign-in failed: ${error.message}`);
    return data;
  }

  async function signUp(fullName, phone, email, password, department) {
    if (!isSupabaseConfigured) throw new Error("Worker registration requires Supabase configuration.");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          requested_role: "worker",
          worker_department: department,
        },
      },
    });
    if (error) throw new Error(`Registration failed: ${error.message}`);
    return data;
  }

  async function signOut() {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(`Sign-out failed: ${error.message}`);
  }

  const value = useMemo(() => ({
    configured: isSupabaseConfigured,
    configurationError: supabaseConfigError,
    previewMode: !isSupabaseConfigured && !supabaseConfigError,
    session,
    profile,
    authLoading,
    profileError,
    signIn,
    signUp,
    signOut,
  }), [session, profile, authLoading, profileError]);

  return <WorkerAuthContext.Provider value={value}>{children}</WorkerAuthContext.Provider>;
}

export function useWorkerAuth() {
  const context = useContext(WorkerAuthContext);
  if (!context) throw new Error("useWorkerAuth must be used within WorkerAuthProvider.");
  return context;
}
