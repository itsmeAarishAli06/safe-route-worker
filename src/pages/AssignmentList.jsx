import { useMemo, useState } from "react";
import { ClipboardList, Search, SlidersHorizontal, X } from "lucide-react";
import AssignmentCard from "../components/AssignmentCard.jsx";
import { compareDueDates, formatCategory, isCompleted } from "../data/assignments.js";

export default function AssignmentList({ assignments, mode = "all" }) {
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("All priorities");
  const [status, setStatus] = useState("All statuses");
  const [sort, setSort] = useState("due");

  const title = mode === "active" ? "Active assignments" : mode === "completed" ? "Completed work" : "My assignments";
  const subtitle = mode === "active"
    ? "Work accepted, underway, or waiting on a next step."
    : mode === "completed"
      ? "Work submitted for review, resolved jobs, and cancelled assignments."
      : "Review and manage the assignments currently shared with your team.";

  const filtered = useMemo(() => assignments
    .filter((item) => {
      const matchesMode = mode === "all" || (mode === "active" ? !isCompleted(item) : isCompleted(item));
      const searchText = `${item.id} ${formatCategory(item.category)} ${item.category} ${item.title} ${item.description} ${item.location}`.toLowerCase();
      return matchesMode
        && searchText.includes(query.trim().toLowerCase())
        && (priority === "All priorities" || item.priority === priority)
        && (status === "All statuses" || item.status === status);
    })
    .sort((a, b) => {
      if (sort === "recent") {
        return new Date(b.updatedAt || `${b.assignedDate}T12:00:00`) - new Date(a.updatedAt || `${a.assignedDate}T12:00:00`);
      }
      if (sort === "priority") {
        const order = { Critical: 0, High: 1, Normal: 2, Low: 3 };
        return order[a.priority] - order[b.priority] || compareDueDates(a, b);
      }
      return compareDueDates(a, b);
    }), [assignments, mode, priority, query, sort, status]);

  function clearFilters() {
    setQuery("");
    setPriority("All priorities");
    setStatus("All statuses");
    setSort("due");
  }

  const hasFilters = Boolean(query.trim())
    || priority !== "All priorities"
    || status !== "All statuses";

  return (
    <div className="page-stack assignment-queue">
      <section className="page-heading">
        <div>
          <p className="eyebrow">FIELD WORK</p>
          <h1>{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <div className="queue-count" aria-live="polite">
          <strong>{filtered.length}</strong>
          <span>{filtered.length === 1 ? "assignment" : "assignments"}</span>
        </div>
      </section>

      <section className="panel filter-panel" aria-label="Search and filter assignments">
        <div className="search-field">
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="assignment-search">Search assignments</label>
          <input id="assignment-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reference, issue, or location" />
          {query && <button className="clear-search" onClick={() => setQuery("")} aria-label="Clear search"><X size={15} /></button>}
        </div>
        <div className="filter-control">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <label className="sr-only" htmlFor="priority-filter">Filter by priority</label>
          <select id="priority-filter" value={priority} onChange={(event) => setPriority(event.target.value)}>
            <option>All priorities</option>
            <option>Critical</option><option>High</option><option>Normal</option><option>Low</option>
          </select>
        </div>
        <div className="filter-control">
          <label className="sr-only" htmlFor="status-filter">Filter by status</label>
          <select id="status-filter" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All statuses</option>
            <option>Assigned</option><option>Accepted</option><option>In progress</option><option>Blocked</option><option>Flagged</option><option>Submitted for resolution</option><option>Resolved</option><option>Cancelled</option>
          </select>
        </div>
        <div className="filter-control sort-control">
          <label className="sr-only" htmlFor="assignment-sort">Sort assignments</label>
          <select id="assignment-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="due">Sort: Due date</option>
            <option value="recent">Sort: Recently updated</option>
            <option value="priority">Sort: Priority</option>
          </select>
        </div>
        {hasFilters && (
          <button type="button" className="clear-filters-button" onClick={clearFilters}>
            <X size={15} aria-hidden="true" /> Clear filters
          </button>
        )}
      </section>

      {filtered.length ? (
        <section className="assignment-list queue-list" aria-label={title}>
          {filtered.map((assignment) => <AssignmentCard key={assignment.id} assignment={assignment} />)}
        </section>
      ) : (
        <section className="empty-state panel">
          <span className="empty-icon"><ClipboardList size={25} /></span>
          <h2>No assignments found</h2>
          <p>{query || priority !== "All priorities" || status !== "All statuses" ? "Try changing your search or clearing the filters." : "There are no assignments in this view right now."}</p>
          {(query || priority !== "All priorities" || status !== "All statuses") && <button className="button button-secondary" onClick={clearFilters}>Clear filters</button>}
        </section>
      )}
    </div>
  );
}
