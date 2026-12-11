import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "./components/AppShell.jsx";
import PageLoadingSkeleton, { AccessLoadingCard } from "./components/LoadingStates.jsx";
import AssignmentDetail from "./pages/AssignmentDetail.jsx";
import AssignmentList from "./pages/AssignmentList.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Login from "./pages/Login.jsx";
import Notifications from "./pages/Notifications.jsx";
import Register from "./pages/Register.jsx";
import WorkerProfile from "./pages/WorkerProfile.jsx";
import {
  acceptAssignment as acceptAssignmentOperation,
  addProgressNote as addProgressNoteOperation,
  flagAssignment as flagAssignmentOperation,
  loadAssignments,
  persistAssignments,
  reportBlocker as reportBlockerOperation,
  startWork as startWorkOperation,
  submitForResolution as submitForResolutionOperation,
} from "./services/assignmentService.js";
import { isSupabaseConfigured, supabaseConfigError } from "./services/supabaseClient.js";
import { useWorkerAuth } from "./services/workerAuth.jsx";
import { loadWorkerAssignments, runSupabaseWorkerOperation } from "./services/supabaseWorkerService.js";

export default function App() {
  const auth = useWorkerAuth();
  const location = useLocation();
  const storedState = useRef(null);
  if (!storedState.current) {
    storedState.current = isSupabaseConfigured || supabaseConfigError
      ? { assignments: [], warning: "" }
      : loadAssignments();
  }
  const [assignments, setAssignments] = useState(storedState.current.assignments);
  const assignmentsRef = useRef(storedState.current.assignments);
  const skipFirstSave = useRef(true);
  const [persistenceNotice, setPersistenceNotice] = useState(storedState.current.warning);
  const [dataLoading, setDataLoading] = useState(isSupabaseConfigured);
  const [dataError, setDataError] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured || !auth.profile) return undefined;
    let active = true;
    setDataLoading(true);
    setDataError("");
    loadWorkerAssignments(auth.profile)
      .then((next) => {
        if (active) {
          assignmentsRef.current = next;
          setAssignments(next);
        }
      })
      .catch((error) => {
        if (active) setDataError(error instanceof Error ? error.message : "Could not load worker assignments.");
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [auth.profile]);

  useEffect(() => {
    if (isSupabaseConfigured || supabaseConfigError) return;
    if (skipFirstSave.current) {
      skipFirstSave.current = false;
      return;
    }

    try {
      persistAssignments(assignments);
      setPersistenceNotice("");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown browser storage error.";
      setPersistenceNotice(`Changes are visible in this page but could not be saved in this browser: ${detail}`);
    }
  }, [assignments]);

  async function runOperation(operationName, operation, id, ...args) {
    if (isSupabaseConfigured) {
      try {
        const next = await runSupabaseWorkerOperation(auth.profile, operationName, id, ...args);
        assignmentsRef.current = next;
        setAssignments(next);
        setDataError("");
        return { ok: true };
      } catch (error) {
        try {
          const refreshed = await loadWorkerAssignments(auth.profile);
          assignmentsRef.current = refreshed;
          setAssignments(refreshed);
        } catch (refreshError) {
          const refreshMessage = refreshError instanceof Error ? refreshError.message : "Could not refresh assignment data.";
          setDataError(refreshMessage);
        }
        return {
          ok: false,
          error: error instanceof Error ? error.message : "The worker update could not be saved.",
        };
      }
    }

    try {
      const next = operation(assignmentsRef.current, id, ...args);
      assignmentsRef.current = next;
      setAssignments(next);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "The worker update could not be saved.",
      };
    }
  }

  const workerActions = {
    accept: (id) => runOperation("accept", acceptAssignmentOperation, id),
    flag: (id, reason, note) => runOperation("flag", flagAssignmentOperation, id, reason, note),
    start: (id, note) => runOperation("start", startWorkOperation, id, note),
    addNote: (id, note) => runOperation("addNote", addProgressNoteOperation, id, note),
    reportBlocker: (id, category, description) => runOperation("reportBlocker", reportBlockerOperation, id, category, description),
    submit: (id, completionNote, beforePhotos, afterPhotos) => runOperation(
      "submit",
      submitForResolutionOperation,
      id,
      completionNote,
      beforePhotos,
      afterPhotos,
    ),
  };
  const handleSignOut = async () => {
    try {
      await auth.signOut();
      setAssignments([]);
      assignmentsRef.current = [];
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Could not sign out.");
    }
  };
  const withShell = (page) => (
    <WorkerRouteGuard auth={auth}>
      <AppShell
        assignments={assignments}
        persistenceNotice={isSupabaseConfigured ? dataError : persistenceNotice}
        workerProfile={auth.profile}
        onSignOut={isSupabaseConfigured ? handleSignOut : undefined}
      >
        {dataLoading ? <PageLoadingSkeleton pathname={location.pathname} /> : page}
      </AppShell>
    </WorkerRouteGuard>
  );

  return (
    <Routes>
      <Route
        path="/login"
        element={isSupabaseConfigured && auth.session ? <Navigate to="/" replace /> : <Login />}
      />
      <Route
        path="/register"
        element={isSupabaseConfigured && auth.session ? <Navigate to="/" replace /> : <Register />}
      />
      <Route path="/" element={withShell(<Dashboard assignments={assignments} profile={auth.profile} />)} />
      <Route path="/assignments" element={withShell(<AssignmentList assignments={assignments} />)} />
      <Route path="/assignments/active" element={withShell(<AssignmentList assignments={assignments} mode="active" />)} />
      <Route path="/assignments/completed" element={withShell(<AssignmentList assignments={assignments} mode="completed" />)} />
      <Route path="/assignments/:id" element={withShell(<AssignmentDetail assignments={assignments} workerActions={workerActions} />)} />
      <Route path="/notifications" element={withShell(<Notifications assignments={assignments} />)} />
      <Route path="/profile" element={withShell(<WorkerProfile profile={auth.profile} />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function WorkerRouteGuard({ auth, children }) {
  const location = useLocation();

  if (auth.configurationError) {
    return (
      <main className="login-page">
        <section className="panel" role="alert">
          <h1>Supabase configuration is incomplete</h1>
          <p>{auth.configurationError}</p>
        </section>
      </main>
    );
  }
  if (!isSupabaseConfigured) return children;
  if (auth.authLoading) return <AccessLoadingCard message="Checking your sign-in and worker access." />;
  if (!auth.session) return <Navigate to="/login" state={{ from: location }} replace />;
  if (auth.profileError) {
    return (
      <main className="login-page">
        <section className="panel" role="alert">
          <h1>Worker access could not be verified</h1>
          <p>{auth.profileError}</p>
          <button type="button" className="button button-secondary" onClick={auth.signOut}>Sign out</button>
        </section>
      </main>
    );
  }
  if (!auth.profile) return <AccessLoadingCard message="Loading your worker profile and workspace." />;
  return children;
}
