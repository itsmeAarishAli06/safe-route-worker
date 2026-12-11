import { ArrowRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { formatCategory, formatDate, isOverdue } from "../data/assignments.js";
import { PriorityBadge, StatusBadge } from "./Badges.jsx";

export default function AssignmentCard({ assignment, compact = false }) {
  const overdue = isOverdue(assignment);
  const priorityClass = compact ? `assignment-card-priority-${String(assignment.priority).toLowerCase()}` : "";
  return (
    <article className={`assignment-card ${compact ? "assignment-card-compact assignment-card-priority" : ""} ${priorityClass}`}>
      <div className="assignment-card-main">
        <div className="assignment-card-heading">
          <div className="assignment-title-wrap">
            <span className="reference">{assignment.id}</span>
            <h3>
              <Link to={`/assignments/${assignment.id}`}>{assignment.title}</Link>
            </h3>
          </div>
        </div>
        <p className="assignment-category">{formatCategory(assignment.category)}</p>
        <p className="assignment-location">
          <MapPin size={15} aria-hidden="true" />
          <span>{assignment.location}</span>
        </p>
        <div className="assignment-card-dates">
          <span><small>Assigned</small><strong>{formatDate(assignment.assignedDate)}</strong></span>
          <span className={overdue ? "assignment-due-overdue" : ""}>
            <small>Due date</small>
            <strong>{formatDate(assignment.dueDate)}</strong>
            {overdue && <em>Overdue</em>}
          </span>
        </div>
      </div>
      <div className="assignment-card-meta">
        <div className="badge-group">
          <PriorityBadge priority={assignment.priority} />
          <StatusBadge status={assignment.status} />
        </div>
        <Link to={`/assignments/${assignment.id}`} className="assignment-view-link">View details <ArrowRight size={14} /></Link>
      </div>
      {(assignment.flag || assignment.blockers?.some((blocker) => blocker.status === "Open")) && (
        <div className="assignment-alerts">
          {assignment.flag && (
            <p className="assignment-alert assignment-flag-alert">
              <strong>Flagged · {assignment.flag.reason}</strong>
              {assignment.flag.note && <span>{assignment.flag.note}</span>}
            </p>
          )}
          {assignment.blockers?.filter((blocker) => blocker.status === "Open").map((blocker) => (
            <p className="assignment-alert assignment-blocker-alert" key={blocker.id}>
              <strong>Blocked · {blocker.category}</strong>
              <span>{blocker.description}</span>
            </p>
          ))}
        </div>
      )}
    </article>
  );
}
