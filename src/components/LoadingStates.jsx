function LoadingBars({ lines = 3 }) {
  return (
    <div className="loading-bars" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <span className={`loading-bar loading-bar-${index + 1}`} key={index} />
      ))}
    </div>
  );
}

function LoadingCard({ className = "", lines = 3 }) {
  return (
    <div className={`loading-skeleton-card ${className}`} aria-hidden="true">
      <div className="loading-card-content"><LoadingBars lines={lines} /></div>
      <div className="loading-card-meta"><span className="loading-bar" /><span className="loading-bar" /></div>
    </div>
  );
}

export function AccessLoadingCard({ message }) {
  return (
    <main className="access-loading" role="status" aria-live="polite">
      <div className="access-loading-brand">
        <span className="brand-mark"><img src="/Logo.png" alt="" aria-hidden="true" /></span>
        <span className="brand-copy"><strong>SafeRoute</strong><span>WORKER PORTAL</span></span>
      </div>
      <section className="access-loading-card">
        <span className="access-loading-spinner" aria-hidden="true" />
        <p className="eyebrow">SECURE WORKSPACE</p>
        <h1>Preparing your workspace</h1>
        <p>{message}</p>
        <div className="access-loading-lines" aria-hidden="true">
          <span /><span /><span />
        </div>
      </section>
    </main>
  );
}

export default function PageLoadingSkeleton({ pathname }) {
  const route = pathname.replace(/\/+$/, "") || "/";
  const isAssignmentDetail = route.startsWith("/assignments/")
    && !["/assignments/active", "/assignments/completed"].includes(route);
  const variant = route === "/"
    ? "dashboard"
    : isAssignmentDetail
      ? "detail"
      : route === "/notifications"
        ? "notifications"
        : route === "/profile"
          ? "profile"
          : "assignments";

  return (
    <section className={`page-loading page-loading-${variant}`} role="status" aria-live="polite">
      <span className="sr-only">Loading page content…</span>
      <header className="page-loading-heading" aria-hidden="true">
        <div>
          <span className="loading-bar loading-eyebrow" />
          <span className="loading-bar loading-title" />
          <span className="loading-bar loading-subtitle" />
        </div>
        {variant === "assignments" && <span className="loading-bar loading-count" />}
      </header>

      {variant === "assignments" && (
        <>
          <div className="loading-filter-card" aria-hidden="true">
            <span className="loading-bar" />
            <span className="loading-bar" />
            <span className="loading-bar" />
            <span className="loading-bar" />
          </div>
          <div className="page-loading-assignment-list">
            {Array.from({ length: 4 }, (_, index) => <LoadingCard key={index} lines={4} />)}
          </div>
        </>
      )}

      {variant === "dashboard" && (
        <>
          <LoadingCard className="loading-hero-card" lines={3} />
          <div className="loading-metric-grid">
            {Array.from({ length: 4 }, (_, index) => <LoadingCard key={index} lines={2} />)}
          </div>
          <div className="loading-dashboard-grid">
            <div><LoadingCard lines={4} /><LoadingCard lines={3} /></div>
            <div><LoadingCard lines={3} /><LoadingCard lines={3} /></div>
          </div>
        </>
      )}

      {variant === "detail" && (
        <div className="loading-detail-grid">
          <div><LoadingCard lines={5} /><LoadingCard lines={4} /></div>
          <div><LoadingCard lines={4} /><LoadingCard lines={3} /></div>
        </div>
      )}

      {variant === "notifications" && (
        <LoadingCard className="loading-list-card" lines={5} />
      )}

      {variant === "profile" && (
        <div className="loading-profile-grid">
          <LoadingCard lines={5} />
          <LoadingCard lines={3} />
        </div>
      )}
    </section>
  );
}
