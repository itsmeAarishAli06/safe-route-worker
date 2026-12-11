import { Activity, ClipboardCheck, MapPin, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

const highlights = [
  { Icon: ClipboardCheck, text: "A clear view of your assigned work" },
  { Icon: Activity, text: "Simple, traceable progress updates" },
  { Icon: MapPin, text: "Location and evidence in one place" },
];

export default function AuthBrandPanel({ isRegister = false }) {
  return (
    <section className={`login-brand-panel ${isRegister ? "login-brand-panel-register" : ""}`}>
      <Link to={isRegister ? "/login" : "/"} className="brand login-brand" aria-label="SafeRoute worker portal">
        <span className="brand-mark"><img src="/Logo.png" alt="" aria-hidden="true" /></span>
        <span className="brand-copy"><strong>SafeRoute</strong><span>WORKER PORTAL</span></span>
      </Link>
      <div className="login-message">
        <p className="eyebrow-light"><span className="auth-brand-live-dot" /> FIELD OPERATIONS</p>
        <h1>{isRegister ? <>Bring your field work<br /><em>together.</em></> : <>Safer streets<br /><em>start with your work.</em></>}</h1>
        <p>{isRegister
          ? "Create your worker account to receive assignments and keep your team updated from the field."
          : "A focused workspace for reviewing assignments, reporting progress and resolving infrastructure issues."}</p>
        <ul className="auth-brand-highlights">
          {highlights.map(({ Icon, text }) => (
            <li key={text}><span><Icon size={16} aria-hidden="true" /></span>{text}</li>
          ))}
        </ul>
      </div>
      <div className="login-panel-footer">
        <span><ShieldCheck size={16} aria-hidden="true" /> Worker-only access</span>
        <span>SafeRoute field operations</span>
      </div>
    </section>
  );
}
