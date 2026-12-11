import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Activity,
  Bell,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { getWorkerNotifications } from "../data/workerNotifications.js";
import { formatWorkerRole } from "../data/workerProfile.js";
import { Button } from "./Button.jsx";

const navItems = [
  { to: "/", label: "Dashboard", Icon: LayoutDashboard, end: true },
  { to: "/assignments", label: "My assignments", Icon: ClipboardList },
  { to: "/assignments/active", label: "Active work", Icon: Activity },
  { to: "/assignments/completed", label: "Completed work", Icon: CheckCheck },
  { to: "/notifications", label: "Notifications", Icon: Bell, badge: true },
];

const mobileNavItems = [
  { to: "/", label: "Dashboard", compactLabel: "Home", Icon: LayoutDashboard, end: true },
  { to: "/assignments", label: "Assignments", compactLabel: "Jobs", Icon: ClipboardList, end: true },
  { to: "/assignments/active", label: "Active work", compactLabel: "Active", Icon: Activity, end: true },
  { to: "/assignments/completed", label: "Completed", compactLabel: "Done", ariaLabel: "Completed work", Icon: CheckCheck, end: true },
  { to: "/notifications", label: "Notifications", compactLabel: "Alerts", Icon: Bell, end: true, badge: true },
  { to: "/profile", label: "Profile", compactLabel: "Profile", Icon: UserRound, end: true },
];

function isNavItemActive(to, pathname, isActive) {
  return isActive || (
    to === "/assignments"
    && pathname.startsWith("/assignments/")
    && !["/assignments/active", "/assignments/completed"].includes(pathname)
  );
}

function pageContext(pathname) {
  if (pathname === "/") return { name: "Dashboard", section: "FIELD OPERATIONS", description: "Your worker overview" };
  if (pathname === "/assignments/active") return { name: "Active work", section: "ASSIGNMENTS", description: "Work accepted, underway, or waiting on a next step" };
  if (pathname === "/assignments/completed") return { name: "Completed work", section: "ASSIGNMENTS", description: "Submitted work, confirmed resolutions, and cancelled assignments" };
  if (pathname === "/assignments") return { name: "My assignments", section: "ASSIGNMENTS", description: "Your current assignment queue" };
  if (pathname === "/notifications") return { name: "Notifications", section: "FIELD OPERATIONS", description: "Updates on assignments and reviews" };
  if (pathname === "/profile") return { name: "Worker profile", section: "ACCOUNT", description: "Worker account preview" };
  if (pathname.startsWith("/assignments/")) return { name: "Assignment details", section: "ASSIGNMENTS", description: "Review hazard and record field work" };
  return { name: "Worker portal", section: "FIELD OPERATIONS", description: "" };
}

function SidebarContent({ onNavigate, notificationCount, pathname, workerProfile, onSignOut }) {
  const workerName = workerProfile?.full_name || "Jordan Miller";
  const workerRole = workerProfile ? formatWorkerRole(workerProfile.role) : "Field Technician";
  const initials = workerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <>
      <Link to="/" className="brand" onClick={onNavigate} aria-label="SafeRoute worker portal home">
        <span className="brand-mark"><img src="/Logo.png" alt="" aria-hidden="true" /></span>
        <span className="brand-copy">
          <strong>SafeRoute</strong>
          <span>WORKER PORTAL</span>
        </span>
      </Link>
      <div className="nav-section-label">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Main navigation">
        {navItems.map(({ to, label, Icon, end, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end || to === "/assignments"}
            onClick={onNavigate}
            className={({ isActive }) => `nav-link ${isNavItemActive(to, pathname, isActive) ? "nav-link-active" : ""}`}
          >
            <span className="nav-icon-wrap"><Icon size={17} strokeWidth={1.9} aria-hidden="true" /></span>
            <span className="nav-link-label">{label}</span>
            {badge && notificationCount > 0 && <span className="nav-count" aria-label={`${notificationCount} open updates`}>{notificationCount}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-account-label">ACCOUNT</div>
      <NavLink to="/profile" onClick={onNavigate} className={({ isActive }) => `nav-link account-link ${isActive ? "nav-link-active" : ""}`}>
        <span className="nav-icon-wrap"><UserRound size={17} strokeWidth={1.9} aria-hidden="true" /></span>
        <span className="nav-link-label">Worker profile</span>
      </NavLink>
      <div className="sidebar-bottom">
        <div className="secure-note">
          <ShieldCheck size={17} aria-hidden="true" />
          <span>Staff workspace<br /><strong>Secure access</strong></span>
        </div>
        <Link to="/profile" onClick={onNavigate} className="sidebar-profile">
          <div className="avatar">{initials}</div>
          <div className="profile-copy"><strong>{workerName}</strong><span>{workerRole}</span></div>
          <ChevronDown size={15} className="profile-chevron" />
        </Link>
        {onSignOut ? (
          <button type="button" onClick={onSignOut} className="sidebar-signout"><LogOut size={16} /> Sign out</button>
        ) : (
          <Link to="/login" onClick={onNavigate} className="sidebar-signout"><LogOut size={16} /> Sign out</Link>
        )}
      </div>
    </>
  );
}

function MobileBottomNavigation({ pathname, notificationCount }) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {mobileNavItems.map(({ to, label, compactLabel, ariaLabel, Icon, end, badge }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          aria-label={`${ariaLabel || label}${badge && notificationCount ? `, ${notificationCount} open updates` : ""}`}
          className={({ isActive }) => `mobile-bottom-link ${isNavItemActive(to, pathname, isActive) ? "mobile-bottom-link-active" : ""}`}
        >
          <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
          {badge && notificationCount > 0 && <span className="mobile-nav-count" aria-hidden="true">{notificationCount > 9 ? "9+" : notificationCount}</span>}
          <span className="mobile-bottom-label">{label}</span>
          <span className="mobile-bottom-label-compact" aria-hidden="true">{compactLabel}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function NotificationsMenu({ notifications, onNavigate }) {
  return (
    <div className="topbar-popover notification-popover">
      <div className="popover-heading">
        <div><strong>Assignment updates</strong><span>{notifications.length} open item{notifications.length === 1 ? "" : "s"}</span></div>
        <Link to="/notifications" onClick={onNavigate}>View all</Link>
      </div>
      {notifications.length ? (
        <div className="popover-list">
          {notifications.slice(0, 4).map((notification) => (
            <Link to={`/assignments/${notification.assignmentId}`} onClick={onNavigate} className="popover-item" key={notification.id}>
              <span className={`popover-dot popover-dot-${notification.type}`} />
              <span><strong>{notification.title}</strong><small>{notification.assignmentId} · {notification.detail}</small></span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="popover-empty">No flagged work, open blockers, or pending reviews.</p>
      )}
    </div>
  );
}

function ProfileMenu({ onNavigate, workerProfile, onSignOut }) {
  const workerName = workerProfile?.full_name || "Jordan Miller";
  const workerRole = workerProfile ? formatWorkerRole(workerProfile.role) : "Field Technician";
  const initials = workerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <div className="topbar-popover profile-popover">
      <div className="profile-popover-heading">
        <div className="avatar">{initials}</div>
        <span><strong>{workerName}</strong><small>{workerRole}</small></span>
      </div>
      <Link to="/profile" onClick={onNavigate}><UserRound size={16} /> Worker profile</Link>
      {onSignOut ? (
        <button type="button" onClick={onSignOut}><LogOut size={16} /> Sign out</button>
      ) : (
        <Link to="/login" onClick={onNavigate}><LogOut size={16} /> Sign out</Link>
      )}
      {!workerProfile && <p>Preview profile · staff sign-in is not connected</p>}
    </div>
  );
}

export default function AppShell({ children, assignments = [], persistenceNotice = "", workerProfile, onSignOut }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePopover, setActivePopover] = useState("");
  const location = useLocation();
  const notifications = getWorkerNotifications(assignments);
  const context = pageContext(location.pathname);
  useEffect(() => {
    function handleEscape(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setActivePopover("");
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);
  const closeOverlays = () => {
    setMenuOpen(false);
    setActivePopover("");
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <SidebarContent notificationCount={notifications.length} pathname={location.pathname} workerProfile={workerProfile} onSignOut={onSignOut} />
      </aside>
      {menuOpen && (
        <div className="mobile-nav-layer">
          <button className="mobile-nav-backdrop" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />
          <aside className="mobile-sidebar" role="dialog" aria-modal="true" aria-label="Worker navigation">
            <button className="mobile-nav-close" onClick={() => setMenuOpen(false)} aria-label="Close navigation">
              <X size={20} />
            </button>
            <SidebarContent
              notificationCount={notifications.length}
              pathname={location.pathname}
              onNavigate={() => setMenuOpen(false)}
              workerProfile={workerProfile}
              onSignOut={onSignOut ? () => { setMenuOpen(false); onSignOut(); } : undefined}
            />
          </aside>
        </div>
      )}
      <div className="app-main">
        <header className="topbar">
          <button
            className="mobile-menu-button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
            aria-expanded={menuOpen}
          >
            <Menu size={21} />
          </button>
          <div className="topbar-title">
            <span className="topbar-eyebrow">
              <span className="topbar-brand-name">SafeRoute</span>
              <img className="topbar-brand-logo" src="/Logo.png" alt="SafeRoute" />
              <span className="breadcrumb-separator">/</span>{context.section}
            </span>
            <span className="topbar-page">{context.name}</span>
            <span className="topbar-description">{context.description}</span>
          </div>
          <div className="topbar-actions">
            <span className="shift-status"><span className="online-dot" /> On shift</span>
            <div className="topbar-divider" />
            <div className="topbar-menu-wrap notification-menu-wrap">
              <button
                type="button"
                className={`topbar-icon-button ${activePopover === "notifications" ? "topbar-icon-active" : ""}`}
                onClick={() => setActivePopover(activePopover === "notifications" ? "" : "notifications")}
                aria-label={`Notifications${notifications.length ? `, ${notifications.length} open updates` : ""}`}
                aria-expanded={activePopover === "notifications"}
                aria-controls="worker-notifications-menu"
              >
                <Bell size={19} />
                {notifications.length > 0 && <span className="topbar-unread">{notifications.length > 9 ? "9+" : notifications.length}</span>}
              </button>
              {activePopover === "notifications" && (
                <div id="worker-notifications-menu">
                  <NotificationsMenu notifications={notifications} onNavigate={closeOverlays} />
                </div>
              )}
            </div>
            <div className="topbar-divider" />
            <div className="topbar-menu-wrap">
              <button
                type="button"
                className={`topbar-profile-button ${activePopover === "profile" ? "topbar-profile-active" : ""}`}
                onClick={() => setActivePopover(activePopover === "profile" ? "" : "profile")}
                aria-expanded={activePopover === "profile"}
                aria-controls="worker-profile-menu"
              >
                <span className="avatar avatar-small">{workerProfile?.full_name?.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "JM"}</span>
                <span className="topbar-user-copy"><strong>{workerProfile?.full_name || "Jordan Miller"}</strong><small>{workerProfile ? formatWorkerRole(workerProfile.role) : "Field Technician"}</small></span>
                <ChevronDown size={15} />
              </button>
              {activePopover === "profile" && (
                <div id="worker-profile-menu">
                  <ProfileMenu onNavigate={closeOverlays} workerProfile={workerProfile} onSignOut={onSignOut} />
                </div>
              )}
            </div>
            {onSignOut ? (
              <Button onClick={onSignOut} variant="text" className="topbar-signout"><LogOut size={15} /> Sign out</Button>
            ) : (
              <Button to="/login" variant="text" className="topbar-signout"><LogOut size={15} /> Sign out</Button>
            )}
          </div>
        </header>
        <main className="page-content" key={location.pathname} onClick={() => activePopover && setActivePopover("")}>
          {persistenceNotice && <div className="persistence-notice" role="status">{persistenceNotice}</div>}
          {children}
        </main>
        <footer className="app-footer">
          <span>SafeRoute field operations</span>
          <span>{workerProfile ? "Worker assignments · private team updates" : "Temporary mock data · changes save in this browser; photo files are session-only"}</span>
        </footer>
      </div>
      <MobileBottomNavigation pathname={location.pathname} notificationCount={notifications.length} />
    </div>
  );
}
