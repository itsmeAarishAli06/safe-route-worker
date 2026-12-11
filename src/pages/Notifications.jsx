import { AlertTriangle, ArrowRight, Bell, CheckCircle2, Clock3 } from "lucide-react";
import { Link } from "react-router-dom";
import { getWorkerNotifications } from "../data/workerNotifications.js";

const icons = {
  flagged: AlertTriangle,
  blocked: AlertTriangle,
  review: Clock3,
};

export default function Notifications({ assignments }) {
  const notifications = getWorkerNotifications(assignments);

  return (
    <div className="page-stack notifications-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">FIELD OPERATIONS</p>
          <h1>Notifications</h1>
          <p className="page-subtitle">Assignment updates that need your attention or are awaiting a review.</p>
        </div>
        <span className="queue-count"><strong>{notifications.length}</strong><span>open updates</span></span>
      </section>

      {notifications.length ? (
        <section className="notification-list" aria-label="Assignment notifications">
          {notifications.map((notification) => {
            const Icon = icons[notification.type] || Bell;
            return (
              <article className={`notification-card notification-${notification.type}`} key={notification.id}>
                <span className="notification-icon"><Icon size={19} /></span>
                <div className="notification-copy">
                  <span className="reference">{notification.assignmentId} · {notification.dateLabel}</span>
                  <h2>{notification.title}</h2>
                  <p>{notification.detail}</p>
                </div>
                <Link to={`/assignments/${notification.assignmentId}`} className="notification-open">
                  View assignment <ArrowRight size={15} />
                </Link>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="panel empty-state">
          <span className="empty-icon"><CheckCircle2 size={25} /></span>
          <h2>You’re up to date</h2>
          <p>There are no flagged assignments, active blockers, or work items awaiting review.</p>
        </section>
      )}
    </div>
  );
}
