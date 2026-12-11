import { useState } from "react";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useWorkerAuth } from "../services/workerAuth.jsx";

export default function Login() {
  const auth = useWorkerAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    if (auth.configurationError) {
      setMessage(auth.configurationError);
      return;
    }
    if (!auth.configured) {
      setMessage("Sign-in is in preview mode. Add the Supabase project URL and publishable/anon key to .env.local to enable staff authentication.");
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
      setMessage(error instanceof Error ? error.message : "Sign-in failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <Link to="/" className="brand login-brand">
          <span className="brand-mark"><img src="/Logo.png" alt="" aria-hidden="true" /></span>
          <span className="brand-copy"><strong>SafeRoute</strong><span>WORKER PORTAL</span></span>
        </Link>
        <div className="login-message">
          <p className="eyebrow-light">FIELD OPERATIONS</p>
          <h1>Safer streets<br />start with your work.</h1>
          <p>Review assigned work, share progress with your team, and help keep your community moving safely.</p>
        </div>
        <div className="login-panel-footer">A civic infrastructure service</div>
      </section>
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <Link to="/" className="back-link"><ArrowLeft size={16} /> Back to portal preview</Link>
          <div className="login-form-heading">
            <span className="login-icon"><ShieldCheck size={23} /></span>
            <p className="eyebrow">STAFF ACCESS</p>
            <h2>Sign in to SafeRoute</h2>
            <p>{auth.configured ? "Sign in to view work assigned to your worker account." : "Use your organization’s staff account to access field assignments."}</p>
          </div>
          <form onSubmit={handleSubmit} className="form-stack">
            <label className="field-label" htmlFor="staff-email">Work email <span aria-hidden="true">*</span></label>
            <input id="staff-email" name="staff-email" type="email" autoComplete="username" required placeholder="you@organization.gov" />
            <label className="field-label" htmlFor="staff-password">Password <span aria-hidden="true">*</span></label>
            <input id="staff-password" name="staff-password" type="password" autoComplete="current-password" required placeholder="Enter your password" />
            {message && <p className="form-message" role="status">{message}</p>}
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
