import { AlertCircle, CheckCircle2, Clock3, CircleDot } from "lucide-react";

const priorityClasses = {
  Critical: "priority-critical",
  High: "priority-high",
  Normal: "priority-normal",
  Low: "priority-low",
};

const statusDetails = {
  Assigned: { className: "status-assigned", Icon: CircleDot },
  Accepted: { className: "status-accepted", Icon: CheckCircle2 },
  "In progress": { className: "status-progress", Icon: Clock3 },
  Blocked: { className: "status-blocked", Icon: AlertCircle },
  Flagged: { className: "status-blocked", Icon: AlertCircle },
  "Submitted for resolution": { className: "status-submitted", Icon: CheckCircle2 },
  Resolved: { className: "status-resolved", Icon: CheckCircle2 },
  Cancelled: { className: "status-blocked", Icon: AlertCircle },
};

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge priority-badge ${priorityClasses[priority] || ""}`}>
      <span className="badge-dot" aria-hidden="true" />
      {priority}
    </span>
  );
}

export function StatusBadge({ status }) {
  const detail = statusDetails[status] || statusDetails.Assigned;
  const { Icon } = detail;
  return (
    <span className={`badge status-badge ${detail.className}`}>
      <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
      {status}
    </span>
  );
}
