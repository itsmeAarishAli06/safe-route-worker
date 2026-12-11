import { ArrowLeft, BriefcaseBusiness, Phone, ShieldCheck, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { formatWorkerRole } from "../data/workerProfile.js";

export default function WorkerProfile({ profile }) {
  const workerName = profile?.full_name || "Jordan Miller";
  const initials = workerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const isConnected = Boolean(profile);
  const role = formatWorkerRole(profile?.role || "worker");

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">WORKER ACCOUNT</p>
          <h1>Worker profile</h1>
          <p className="page-subtitle">{isConnected ? "Your account details and access role." : "Preview of the field worker profile."}</p>
        </div>
      </section>
      <section className="profile-layout">
        <article className="panel profile-card">
          <div className="profile-hero">
            <span className="profile-avatar-large">{initials}</span>
            <div><h2>{workerName}</h2><p>{role}{profile?.worker_department ? ` · ${profile.worker_department}` : ""}</p></div>
          </div>
          <div className="profile-details">
            <div><UserRound size={18} /><span><strong>Account role</strong>{role}</span></div>
            {profile?.role === "worker" && <div><BriefcaseBusiness size={18} /><span><strong>Work area</strong>{profile.worker_department || "Not specified"}</span></div>}
            <div><BriefcaseBusiness size={18} /><span><strong>Assigned work</strong>Assignments linked to your worker account</span></div>
            {profile?.phone && <div><Phone size={18} /><span><strong>Contact phone</strong>{profile.phone}</span></div>}
            <div><ShieldCheck size={18} /><span><strong>Account status</strong>{isConnected ? "Authenticated worker account" : "Preview profile · not authenticated"}</span></div>
          </div>
          <p className="profile-note">{isConnected ? "Your profile is managed by your organization." : "Profile information is illustrative. Authentication and account management will be provided by the shared staff sign-in integration."}</p>
        </article>
        <aside className="panel profile-side-note">
          <span className="panel-heading-icon"><ShieldCheck size={19} /></span>
          <h2>Secure staff access</h2>
          <p>{isConnected ? "Use your organization’s approved account for staff access." : "This preview does not store or validate credentials. Use the organization’s approved sign-in when authentication is connected."}</p>
          {!isConnected && <Link to="/login" className="button button-secondary">Sign-in preview</Link>}
        </aside>
      </section>
      <Link to="/" className="side-back-link"><ArrowLeft size={15} /> Back to worker overview</Link>
    </div>
  );
}
