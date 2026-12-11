import { useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Info, ShieldCheck } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthBrandPanel from "../components/AuthBrandPanel.jsx";
import { useWorkerAuth } from "../services/workerAuth.jsx";

function getSignInErrorMessage(error) {
  const message = error instanceof Error ? error.message : "Sign-in failed. Please try again.";
  if (/invalid login credentials|invalid credentials|email or password/i.test(message)) {
    return "The email or password is incorrect. Check your details and try again.";
  }
  if (/email not confirmed/i.test(message)) {
    return "Please confirm your email address before signing in. Check your inbox for the confirmation link.";
  }
  return message.replace(/^Sign-in failed:\s*/i, "");
}

export default function Login() {
  const auth = useWorkerAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice, setNotice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice(null);
    if (auth.configurationError) {
      setNotice({ type: "error", text: auth.configurationError });
      return;
    }
    if (!auth.configured) {
      setNotice({ type: "info", text: "Sign-in is in preview mode. Add the Supabase project URL and publishable/anon key to .env.local to enable staff authentication." });
      return;
    }

    setIsSubmitting(true);
    try {
      await auth.signIn(
        event.currentTarget.elements.namedItem("staff-email").value.trim(),
        event.currentTarget.elements.namedItem("staff-password").value,
      );
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (error) {
      setNotice({ type: "error", text: getSignInErrorMessage(error) });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page auth-page auth-page-login">
      <AuthBrandPanel />
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <Link to="/" className="back-link"><ArrowLeft size={16} /> Worker portal</Link>
          <div className="login-form-heading">
            <span className="login-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
            <p className="eyebrow">STAFF ACCESS</p>
            <h2>Sign in to SafeRoute</h2>
            <p>{auth.configured ? "Sign in to see the assignments and updates linked to your worker account." : "Use your organization’s staff account to access field assignments."}</p>
          </div>
          <form onSubmit={handleSubmit} className="form-stack">
            <label className="field-label" htmlFor="staff-email">Work email <span aria-hidden="true">*</span></label>
            <input id="staff-email" name="staff-email" type="email" autoComplete="username" required placeholder="you@organization.gov" onChange={() => notice && setNotice(null)} aria-invalid={notice?.type === "error"} aria-describedby={notice ? "signin-message" : undefined} />
            <label className="field-label" htmlFor="staff-password">Password <span aria-hidden="true">*</span></label>
            <input id="staff-password" name="staff-password" type="password" autoComplete="current-password" required placeholder="Enter your password" onChange={() => notice && setNotice(null)} aria-invalid={notice?.type === "error"} aria-describedby={notice ? "signin-message" : undefined} />
            {notice && (
              <p id="signin-message" className={`form-message form-message-${notice.type}`} role={notice.type === "error" ? "alert" : "status"} aria-live={notice.type === "error" ? "assertive" : "polite"}>
                {notice.type === "error" ? <AlertCircle size={17} aria-hidden="true" /> : <Info size={17} aria-hidden="true" />}
                <span>{notice.text}</span>
              </p>
            )}
            <button className="button button-primary login-submit" type="submit" disabled={isSubmitting || Boolean(auth.configurationError)}>
              {isSubmitting ? "Signing in…" : auth.configured ? "Sign in" : "Continue"} <ArrowRight size={17} />
            </button>
          </form>
          {auth.configured && (
            <p className="auth-alternate-link">New worker? <Link to="/register">Create a worker account</Link></p>
          )}
          <p className="login-security"><ShieldCheck size={16} /> {auth.configured ? "An administrator assigns work after registration." : "Staff access is managed by your organization."}</p>
          <p className="login-preview-note">{auth.configured ? "Sign-in is managed securely by your organization." : "Preview only. No credentials are sent or stored."}</p>
        </div>
      </section>
    </main>
  );
}
