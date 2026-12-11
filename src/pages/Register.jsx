import { useState } from "react";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useWorkerAuth } from "../services/workerAuth.jsx";

export default function Register() {
  const auth = useWorkerAuth();
  const navigate = useNavigate();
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
      setNotice({ type: "error", text: "Worker registration requires Supabase configuration." });
      return;
    }

    const form = event.currentTarget;
    const fullName = form.elements.namedItem("worker-name").value.trim();
    const phone = form.elements.namedItem("worker-phone").value.trim();
    const email = form.elements.namedItem("worker-email").value.trim();
    const department = form.elements.namedItem("worker-department").value;
    const password = form.elements.namedItem("worker-password").value;
    const confirmation = form.elements.namedItem("worker-password-confirm").value;
    if (password !== confirmation) {
      setNotice({ type: "error", text: "The passwords do not match." });
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await auth.signUp(fullName, phone, email, password, department);
      if (data.session) {
        navigate("/", { replace: true });
      } else {
        setNotice({
          type: "success",
          text: "Account created. Check your email to confirm the address, then sign in. An administrator can assign work after your account is ready.",
        });
      }
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Could not create the worker account. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <Link to="/login" className="brand login-brand" aria-label="SafeRoute worker portal sign in">
          <span className="brand-mark"><img src="/Logo.png" alt="" aria-hidden="true" /></span>
          <span className="brand-copy"><strong>SafeRoute</strong><span>WORKER PORTAL</span></span>
        </Link>
        <div className="login-message">
          <p className="eyebrow-light">FIELD OPERATIONS</p>
          <h1>Join the team<br />keeping streets safer.</h1>
          <p>Create a worker account to receive field assignments and share progress with your team.</p>
        </div>
        <div className="login-panel-footer">A civic infrastructure service</div>
      </section>
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <Link to="/login" className="back-link"><ArrowLeft size={16} /> Back to sign in</Link>
          <div className="login-form-heading">
            <span className="login-icon"><ShieldCheck size={23} /></span>
            <p className="eyebrow">WORKER ACCESS</p>
            <h2>Create a worker account</h2>
            <p>Use your work details. Administrators assign jobs after your account is created.</p>
          </div>
          <form onSubmit={handleSubmit} className="form-stack">
            <label className="field-label" htmlFor="worker-name">Full name <span aria-hidden="true">*</span></label>
            <input id="worker-name" name="worker-name" type="text" autoComplete="name" required maxLength={120} placeholder="Your full name" />
            <label className="field-label" htmlFor="worker-phone">Phone <span aria-hidden="true">*</span></label>
            <input id="worker-phone" name="worker-phone" type="tel" autoComplete="tel" required maxLength={32} placeholder="Your work phone number" />
            <label className="field-label" htmlFor="worker-email">Work email <span aria-hidden="true">*</span></label>
            <input id="worker-email" name="worker-email" type="email" autoComplete="email" required maxLength={254} placeholder="you@organization.gov" />
            <label className="field-label" htmlFor="worker-department">Work area <span aria-hidden="true">*</span></label>
            <select id="worker-department" name="worker-department" required defaultValue="">
              <option value="" disabled>Select your work area</option>
              <option value="Drainage and Flooding">Drainage and Flooding</option>
              <option value="Roads and Potholes">Roads and Potholes</option>
              <option value="Traffic Engineering">Traffic Engineering</option>
              <option value="Public Works and Utilities">Public Works and Utilities</option>
              <option value="Power">Power</option>
            </select>
            <p className="field-help">This helps administrators route assignments. Your account access remains Worker.</p>
            <label className="field-label" htmlFor="worker-password">Password <span aria-hidden="true">*</span></label>
            <input id="worker-password" name="worker-password" type="password" autoComplete="new-password" required minLength={8} placeholder="At least 8 characters" />
            <label className="field-label" htmlFor="worker-password-confirm">Confirm password <span aria-hidden="true">*</span></label>
            <input id="worker-password-confirm" name="worker-password-confirm" type="password" autoComplete="new-password" required minLength={8} placeholder="Enter your password again" />
            <div className="worker-account-role"><span>Account type</span><strong>Worker</strong><small>Administrator and reporter roles are not available through this portal.</small></div>
            {notice && <p className={`form-message ${notice.type === "error" ? "form-message-error" : "form-message-success"}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</p>}
            <button
              className="button button-primary login-submit"
              type="submit"
              disabled={isSubmitting || !auth.configured || Boolean(auth.configurationError)}
            >
              {isSubmitting ? "Creating account…" : "Create worker account"} <ArrowRight size={17} />
            </button>
          </form>
          <p className="login-security"><ShieldCheck size={16} /> You can only see assignments sent to your worker account.</p>
          <p className="login-preview-note">By creating an account, you request Worker Portal access. Administrators assign your work.</p>
        </div>
      </section>
    </main>
  );
}
