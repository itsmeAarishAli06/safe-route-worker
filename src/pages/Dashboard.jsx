import {
  AlertTriangle,
  Activity,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  MapPin,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { Link } from "react-router-dom";
import AssignmentCard from "../components/AssignmentCard.jsx";
import { Button } from "../components/Button.jsx";
import MetricCard from "../components/MetricCard.jsx";
import { compareDueDates, formatDate, isCompleted, isOverdue } from "../data/assignments.js";

function activityFor(assignments) {
  return assignments
    .map((assignment) => {
      const lastNote = assignment.notes?.[assignment.notes.length - 1];
      const timestamp = lastNote?.createdAt || assignment.updatedAt || `${assignment.assignedDate}T12:00:00.000Z`;
      return {
        id: assignment.id,
        assignment,
        timestamp,
        text: lastNote?.content || `Assignment is ${assignment.status.toLowerCase()}.`,
        author: lastNote?.author || "SafeRoute team",
      };
    })
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 4);
}

function formatTime(value) {
  return new Date(value).toLocaleString("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Dashboard({ assignments, profile }) {
  const workerName = profile?.full_name || "Jordan Miller";
  const firstName = workerName.split(/\s+/)[0];
  const initials = workerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const active = assignments.filter((item) => !isCompleted(item));
  const inProgress = assignments.filter((item) => item.status === "In progress");
  const awaitingReview = assignments.filter((item) => item.status === "Submitted for resolution");
  const resolved = assignments.filter((item) => item.status === "Resolved");
  const overdue = active.filter(isOverdue);
  const priorityAssignments = active
    .filter((item) => ["Critical", "High"].includes(item.priority))
    .sort((a, b) => (a.priority === "Critical" ? -1 : 1) - (b.priority === "Critical" ? -1 : 1))
    .slice(0, 3);
  const recentlyUpdated = [...assignments]
    .sort((a, b) => new Date(b.updatedAt || `${b.assignedDate}T12:00:00`) - new Date(a.updatedAt || `${a.assignedDate}T12:00:00`))
    .slice(0, 3);
  const upcoming = active
    .filter((item) => item.dueDate && !isOverdue(item))
    .sort(compareDueDates)
    .slice(0, 4);
  const activity = activityFor(assignments);

  return (
    <div className="page-stack dashboard-stack">
      <section className="welcome-hero">
        <div className="welcome-copy">
          <p className="hero-eyebrow"><span className="hero-eyebrow-line" /> FIELD OPERATIONS <span className="hero-eyebrow-divider">/</span> {new Date().toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}</p>
          <h1>Your work makes<br className="hero-break" /> streets safer.</h1>
          <p>Manage your assignments, report progress and help resolve infrastructure hazards.</p>
          <div className="hero-actions">
            <Button to="/assignments" className="hero-primary"><ClipboardList size={17} /> View my assignments <ArrowRight size={16} /></Button>
            <Link to="/assignments/active" className="hero-secondary"><Activity size={16} aria-hidden="true" /> Continue active work</Link>
          </div>
        </div>
        <div className="hero-side-card">
          <div className="hero-shift-row"><span className="hero-shift-dot" /> SHIFT IN PROGRESS</div>
          <div className="hero-worker">
            <span className="hero-worker-avatar">{initials}</span>
            <span><strong>Good morning, {firstName}</strong><small>{profile ? "Field Worker · SafeRoute" : "Field Technician · North District"}</small></span>
          </div>
          <div className="hero-rule" />
          <div className="hero-priority-row">
            <span className="hero-priority-symbol"><AlertTriangle size={17} /></span>
            <span><strong>{priorityAssignments.length} priority {priorityAssignments.length === 1 ? "assignment" : "assignments"}</strong><small>Critical and high-priority field work</small></span>
            <Link to="/assignments/active" aria-label="View active priority assignments"><ArrowRight size={17} /></Link>
          </div>
        </div>
      </section>

      <section className="metric-grid dashboard-metrics" aria-label="Assignment summary">
        <MetricCard label="Total assigned" value={assignments.length} note="In your current queue" icon={ClipboardList} />
        <MetricCard label="In progress" value={inProgress.length} note="Work underway" icon={Clock3} tone="amber" />
        <MetricCard label="Awaiting review" value={awaitingReview.length} note="Submitted to an administrator" icon={Timer} tone="blue" />
        <MetricCard label="Completed" value={resolved.length} note="Resolution confirmed" icon={CheckCircle2} tone="green" />
      </section>

      {overdue.length > 0 && (
        <section className="attention-banner" aria-label="Overdue assignment notice">
          <span className="attention-icon"><AlertTriangle size={19} /></span>
          <div><strong>{overdue.length} assignment{overdue.length === 1 ? "" : "s"} past due</strong><span>Review the schedule or update your team on any blockers.</span></div>
          <Link to="/assignments/active">Review active work <ArrowRight size={15} /></Link>
        </section>
      )}

      <div className="dashboard-ops-grid">
        <div className="dashboard-main-column">
          <section className="panel dashboard-panel priority-panel">
            <div className="panel-heading">
              <div><span className="section-kicker">NEEDS ATTENTION</span><h2>Priority assignments</h2><p>Critical and high-priority work in your queue</p></div>
              <Link to="/assignments/active" className="text-link">View active work <ArrowRight size={15} /></Link>
            </div>
            {priorityAssignments.length ? (
              <div className="assignment-list dashboard-assignment-list">
                {priorityAssignments.map((assignment) => <AssignmentCard key={assignment.id} assignment={assignment} compact />)}
              </div>
            ) : (
              <div className="dashboard-empty"><CheckCircle2 size={20} /><span>No critical or high-priority active assignments.</span></div>
            )}
          </section>

          <section className="panel dashboard-panel activity-panel">
            <div className="panel-heading">
              <div><span className="section-kicker">FIELD LOG</span><h2>Recent activity</h2><p>Latest notes and assignment updates</p></div>
              <span className="panel-heading-icon"><Clock3 size={18} /></span>
            </div>
            <ol className="activity-list">
              {activity.map((item, index) => (
                <li className="activity-item" key={`${item.id}-${item.timestamp}`}>
                  <span className={`activity-marker ${index === 0 ? "activity-marker-current" : ""}`}><span /></span>
                  <div className="activity-copy">
                    <div className="activity-title-row"><Link to={`/assignments/${item.id}`}><strong>{item.assignment.id}</strong> · {item.assignment.title}</Link><time dateTime={item.timestamp}>{formatTime(item.timestamp)}</time></div>
                    <p>{item.text}</p>
                    <span className="activity-author">{item.author} · Internal worker update</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="dashboard-side-column">
          <section className="panel dashboard-panel deadline-panel">
            <div className="panel-heading">
              <div><span className="section-kicker">PLAN AHEAD</span><h2>Upcoming due dates</h2><p>Your next scheduled assignments</p></div>
              <span className="panel-heading-icon"><CalendarDays size={18} /></span>
            </div>
            {upcoming.length ? (
              <div className="upcoming-list">
                {upcoming.map((item) => (
                  <Link to={`/assignments/${item.id}`} className="upcoming-item" key={item.id}>
                    <span className="upcoming-date"><strong>{new Date(`${item.dueDate}T12:00:00`).toLocaleDateString("en", { day: "2-digit" })}</strong><small>{new Date(`${item.dueDate}T12:00:00`).toLocaleDateString("en", { month: "short" })}</small></span>
                    <span className="upcoming-copy"><strong>{item.title}</strong><small><MapPin size={13} /> {item.location}</small><span className="upcoming-due">Due {formatDate(item.dueDate)}</span></span>
                    <ArrowRight size={16} className="upcoming-arrow" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="dashboard-empty"><CheckCircle2 size={20} /><span>No upcoming due dates.</span></div>
            )}
            <Link to="/assignments/active" className="panel-footer-link">See active assignments <ArrowRight size={15} /></Link>
          </section>

          <section className="panel dashboard-panel recent-panel">
            <div className="panel-heading">
              <div><span className="section-kicker">YOUR QUEUE</span><h2>Recently updated</h2><p>Assignments across all statuses</p></div>
              <Link to="/assignments" className="panel-heading-icon panel-icon-link" aria-label="View all assignments"><ArrowRight size={17} /></Link>
            </div>
            <div className="recent-updates">
              {recentlyUpdated.map((item) => (
                <Link to={`/assignments/${item.id}`} className="recent-update" key={item.id}>
                  <span className={`recent-update-indicator recent-indicator-${["Resolved", "Cancelled"].includes(item.status) ? "done" : item.status === "Submitted for resolution" ? "review" : "active"}`} />
                  <span><strong>{item.title}</strong><small>{item.id} · {item.status === "Submitted for resolution" ? "Awaiting admin review" : item.status}</small></span>
                  <ArrowRight size={14} />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
      <section className="dashboard-tip">
        <span className="tip-icon"><ShieldCheck size={19} /></span>
        <span><strong>Before you head out</strong> Review hazard details and site conditions before starting work. If an assignment needs another authority or materials, flag the blocker for your team.</span>
      </section>
    </div>
  );
}

