import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  MapPin,
  Navigation,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../components/Button.jsx";
import ConfirmationDialog from "../components/ConfirmationDialog.jsx";
import { PriorityBadge, StatusBadge } from "../components/Badges.jsx";
import PhotoUpload from "../components/PhotoUpload.jsx";
import { formatCategory, formatDate, isCompleted } from "../data/assignments.js";
import { blockerCategories, flagReasons } from "../services/assignmentService.js";

const geocodeCache = new Map();
const pendingGeocodes = new Map();
let geocodeQueue = Promise.resolve();
let lastGeocodeRequest = 0;

function getCoordinates(assignment) {
  if (!assignment) return null;
  const rawLatitude = assignment.latitude;
  const rawLongitude = assignment.longitude;
  if (
    rawLatitude === null
    || rawLatitude === undefined
    || String(rawLatitude).trim() === ""
    || rawLongitude === null
    || rawLongitude === undefined
    || String(rawLongitude).trim() === ""
  ) return null;

  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) return null;

  return { latitude, longitude };
}

function geocodeAddress(address) {
  const key = address.trim().toLocaleLowerCase();
  if (geocodeCache.has(key)) return Promise.resolve(geocodeCache.get(key));
  if (pendingGeocodes.has(key)) return pendingGeocodes.get(key);

  const request = geocodeQueue.then(async () => {
    const delay = Math.max(0, 1000 - (Date.now() - lastGeocodeRequest));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastGeocodeRequest = Date.now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", address);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`OpenStreetMap location lookup failed (${response.status}).`);

    const results = await response.json();
    const match = Array.isArray(results) ? results[0] : null;
    return getCoordinates({ latitude: match?.lat, longitude: match?.lon });
  });

  pendingGeocodes.set(key, request);
  geocodeQueue = request.catch(() => null);
  request
    .then((coordinates) => geocodeCache.set(key, coordinates), () => {})
    .finally(() => pendingGeocodes.delete(key))
    .catch(() => {});
  return request;
}

function useAssignmentCoordinates(assignment) {
  const storedCoordinates = getCoordinates(assignment);
  const address = assignment?.location?.trim() || "";
  const [lookup, setLookup] = useState({ address: "", status: "idle", coordinates: null, error: "" });

  useEffect(() => {
    let active = true;
    if (storedCoordinates || !address) {
      setLookup({ address, status: "idle", coordinates: null, error: "" });
      return () => { active = false; };
    }

    setLookup({ address, status: "loading", coordinates: null, error: "" });
    geocodeAddress(address)
      .then((coordinates) => {
        if (active) {
          setLookup({
            address,
            status: coordinates ? "approximate" : "not-found",
            coordinates,
            error: "",
          });
        }
      })
      .catch((error) => {
        if (active) {
          setLookup({
            address,
            status: "error",
            coordinates: null,
            error: error instanceof Error ? error.message : "Could not look up this address.",
          });
        }
      });

    return () => { active = false; };
  }, [address, storedCoordinates?.latitude, storedCoordinates?.longitude]);

  const currentLookup = lookup.address === address;
  return {
    coordinates: storedCoordinates || (currentLookup ? lookup.coordinates : null),
    status: storedCoordinates ? "report" : currentLookup ? lookup.status : "loading",
    error: currentLookup ? lookup.error : "",
  };
}

function AssignmentMap({ assignment, coordinates, status, error }) {
  if (!coordinates) {
    return (
      <div className="map-unavailable" role="status">
        <MapPin size={23} aria-hidden="true" />
        <strong>
          {status === "loading"
            ? "Locating approximate address…"
            : status === "not-found" ? "No map match found" : "Map location unavailable"}
        </strong>
        <span>
          {status === "loading"
            ? "The report address is sent to OpenStreetMap to find an approximate pin."
            : error || "Check the report address or add valid coordinates to the report."}
        </span>
      </div>
    );
  }

  const { latitude, longitude } = coordinates;
  const bounds = [
    Math.max(-180, longitude - 0.01),
    Math.max(-85, latitude - 0.006),
    Math.min(180, longitude + 0.01),
    Math.min(85, latitude + 0.006),
  ].join(",");
  const mapUrl = new URL("https://www.openstreetmap.org/export/embed.html");
  mapUrl.searchParams.set("bbox", bounds);
  mapUrl.searchParams.set("layer", "mapnik");
  mapUrl.searchParams.set("marker", `${latitude},${longitude}`);

  return (
    <div className="assignment-map">
      <iframe
        title={`OpenStreetMap showing ${assignment.title}`}
        src={mapUrl.toString()}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}

function formatTimestamp(value) {
  if (!value) return "Time not recorded";
  return new Date(value).toLocaleString("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getTimeline(assignment) {
  const events = [{
    id: `${assignment.id}-assigned`,
    title: "Assigned to field team",
    detail: assignment.team,
    createdAt: `${assignment.assignedDate}T12:00:00.000Z`,
    kind: "assigned",
  }];

  if (assignment.acceptedAt) {
    events.push({
      id: `${assignment.id}-accepted`,
      title: "Assignment accepted",
      detail: assignment.workerName || assignment.team,
      createdAt: assignment.acceptedAt,
      kind: "accepted",
    });
  }
  if (assignment.startedAt) {
    events.push({
      id: `${assignment.id}-started`,
      title: "Work started",
      detail: assignment.team,
      createdAt: assignment.startedAt,
      kind: "accepted",
    });
  }
  for (const blocker of assignment.blockers || []) {
    events.push({
      id: `${blocker.id}-reported`,
      title: `Blocker reported · ${blocker.category}`,
      detail: blocker.description,
      createdAt: blocker.createdAt,
      kind: blocker.status === "Cleared" ? "cleared" : "blocked",
    });
    if (blocker.clearedAt) {
      events.push({
        id: `${blocker.id}-cleared`,
        title: "Work resumed",
        detail: `${blocker.category} cleared`,
        createdAt: blocker.clearedAt,
        kind: "accepted",
      });
    }
  }
  for (const note of assignment.notes || []) {
    events.push({
      id: note.id,
      title: "Progress note added",
      detail: note.content,
      createdAt: note.createdAt,
      kind: "note",
    });
  }
  if (assignment.flag) {
    events.push({
      id: `${assignment.id}-flag-event`,
      title: `Assignment flagged · ${assignment.flag.reason}`,
      detail: assignment.flag.note || "Awaiting assignment review",
      createdAt: assignment.flag.createdAt,
      kind: "blocked",
    });
  }
  if (assignment.submittedAt) {
    events.push({
      id: `${assignment.id}-submitted`,
      title: "Work submitted for resolution",
      detail: "Awaiting administrator review",
      createdAt: assignment.submittedAt,
      kind: "submitted",
    });
  }
  return events.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export default function AssignmentDetail({ assignments, workerActions }) {
  const { id } = useParams();
  const assignment = assignments.find((item) => item.id === id);
  const [showFlag, setShowFlag] = useState(false);
  const [flagCategory, setFlagCategory] = useState("");
  const [flagNote, setFlagNote] = useState("");
  const [showBlocker, setShowBlocker] = useState(false);
  const [blockerCategory, setBlockerCategory] = useState("");
  const [blockerDescription, setBlockerDescription] = useState("");
  const [startNote, setStartNote] = useState("");
  const [progressNote, setProgressNote] = useState("");
  const [completionNote, setCompletionNote] = useState(assignment?.completionNote || "");
  const [beforePhotos, setBeforePhotos] = useState(assignment?.beforePhotos || []);
  const [afterPhotos, setAfterPhotos] = useState(assignment?.afterPhotos || []);
  const [notice, setNotice] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  if (!assignment) {
    return (
      <section className="panel empty-state not-found">
        <h1>Assignment not found</h1>
        <p>This assignment may no longer be available in the sample queue.</p>
        <Button to="/assignments" variant="secondary">Back to assignment queue</Button>
      </section>
    );
  }

  const completed = isCompleted(assignment);
  const canFlag = !completed && !["Flagged", "Submitted for resolution"].includes(assignment.status);
  const canReportBlocker = ["Accepted", "In progress"].includes(assignment.status);
  const openBlockers = assignment.blockers.filter((blocker) => blocker.status === "Open");
  const timeline = getTimeline(assignment);
  const mapLocation = useAssignmentCoordinates(assignment);
  const coordinates = mapLocation.coordinates;
  const directionsUrl = coordinates
    ? `https://www.google.com/maps/dir/?api=1&destination=${coordinates.latitude},${coordinates.longitude}`
    : `https://www.openstreetmap.org/search?query=${encodeURIComponent(assignment.location || "")}`;

  function showResult(result, successMessage) {
    if (!result.ok) {
      setNotice({ type: "error", text: result.error });
      return false;
    }
    setNotice({ type: "success", text: successMessage });
    return true;
  }

  function handleAccept() {
    setConfirmation("accept");
  }

  async function handleFlag(event) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (showResult(await workerActions.flag(assignment.id, flagCategory, flagNote), "Assignment flagged for review by the responsible team.")) {
        setShowFlag(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStartWork(event) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (showResult(await workerActions.start(assignment.id, startNote), "Work is now in progress.")) {
        setStartNote("");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleProgressNote(event) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (showResult(await workerActions.addNote(assignment.id, progressNote), "Internal progress note added.")) {
        setProgressNote("");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleBlocker(event) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (showResult(
        await workerActions.reportBlocker(assignment.id, blockerCategory, blockerDescription),
        "Blocker reported to the assigned team.",
      )) {
        setShowBlocker(false);
        setBlockerCategory("");
        setBlockerDescription("");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleCompletion(event) {
    event.preventDefault();
    if (completionNote.trim().length < 10) {
      setNotice({ type: "error", text: "Add a meaningful completion note of at least 10 characters." });
      return;
    }
    if (!afterPhotos.length) {
      setNotice({ type: "error", text: "Add at least one after-work photo as completion evidence." });
      return;
    }
    setConfirmation("submit");
  }

  async function confirmWorkerAction() {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      let success = false;
      if (confirmation === "accept") {
        success = showResult(await workerActions.accept(assignment.id), "Assignment accepted.");
      } else if (confirmation === "submit") {
        success = showResult(
          await workerActions.submit(assignment.id, completionNote, beforePhotos, afterPhotos),
          "Work submitted for resolution. An administrator must review and confirm the outcome.",
        );
        if (success) {
          setBeforePhotos([]);
          setAfterPhotos([]);
        }
      }
      if (success) setConfirmation("");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page-stack">
      <Link to="/assignments" className="back-link"><ArrowLeft size={16} /> Assignment queue</Link>
      <section className="detail-heading">
        <div>
          <div className="detail-title-line"><span className="reference">{assignment.id}</span><StatusBadge status={assignment.status} /></div>
          <p className="eyebrow">{formatCategory(assignment.category)}</p>
          <h1>{assignment.title}</h1>
          <p className="detail-location"><MapPin size={17} /> {assignment.location}</p>
        </div>
        <div className="detail-actions">
          {assignment.status === "Assigned" && (
            <Button onClick={handleAccept}><Check size={17} /> Accept assignment</Button>
          )}
          {canFlag && (
            <Button variant="secondary" onClick={() => setShowFlag(!showFlag)}><AlertTriangle size={16} /> Flag a problem</Button>
          )}
        </div>
      </section>

      {notice && (
        <div className={`notice-banner notice-${notice.type}`} role={notice.type === "error" ? "alert" : "status"} aria-live={notice.type === "error" ? "assertive" : "polite"} aria-atomic="true">
          {notice.type === "error" ? <AlertTriangle size={17} /> : <Check size={17} />}
          <span>{notice.text}</span>
          <button aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
        </div>
      )}
      {confirmation === "accept" && (
        <ConfirmationDialog
          title="Accept this assignment?"
          description="You’ll confirm that your team can take responsibility for this field work. You can still report an operational blocker if conditions change."
          onConfirm={confirmWorkerAction}
          onCancel={() => setConfirmation("")}
          isSubmitting={isSubmitting}
          confirmLabel={isSubmitting ? "Accepting…" : "Accept assignment"}
        />
      )}
      {confirmation === "submit" && (
        <ConfirmationDialog
          title="Submit work for resolution?"
          description="Your completion notes and photo evidence will be saved and marked as awaiting administrator review. This does not close the report."
          onConfirm={confirmWorkerAction}
          onCancel={() => setConfirmation("")}
          isSubmitting={isSubmitting}
          confirmLabel={isSubmitting ? "Submitting…" : "Submit for review"}
        />
      )}

      {showFlag && (
        <form className="panel flag-form" onSubmit={handleFlag}>
          <div><h2>Flag assignment problem</h2><p>Identify what prevents your team from taking this work forward.</p></div>
          <label className="field-label" htmlFor="flag-category">Reason <span aria-hidden="true">*</span></label>
          <select id="flag-category" value={flagCategory} onChange={(event) => setFlagCategory(event.target.value)} required>
            <option value="">Choose a reason</option>
            {flagReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
          </select>
          <label className="field-label" htmlFor="flag-note">Explanatory note</label>
          <textarea id="flag-note" rows="3" value={flagNote} onChange={(event) => setFlagNote(event.target.value)} placeholder="Add helpful context for the team reviewing this assignment." />
          <div className="form-actions"><Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Submitting…" : "Submit flag"}</Button><Button type="button" variant="secondary" onClick={() => setShowFlag(false)} disabled={isSubmitting}>Cancel</Button></div>
        </form>
      )}

      <div className="detail-layout">
        <div className="detail-main-column">
          <section className="panel detail-info">
            <div className="panel-heading"><div><h2>Hazard details</h2><p>Review the report before starting work</p></div><PriorityBadge priority={assignment.priority} /></div>
            <p className="detail-description">{assignment.description}</p>
            <div className="detail-meta-grid">
              <div className="detail-meta-item"><MapPin size={17} /><span><strong>Location</strong>{assignment.location}</span></div>
              <div className="detail-meta-item"><CalendarDays size={17} /><span><strong>Assigned</strong>{formatDate(assignment.assignedDate)}</span></div>
              <div className="detail-meta-item"><Clock3 size={17} /><span><strong>Due date</strong>{formatDate(assignment.dueDate)}</span></div>
              <div className="detail-meta-item"><ShieldCheck size={17} /><span><strong>Assigned team</strong>{assignment.team}</span></div>
            </div>
          </section>

          {assignment.flag && (
            <section className="assignment-state-callout flag-state">
              <AlertTriangle size={19} />
              <div>
                <strong>Assignment flagged · {assignment.flag.reason}</strong>
                {assignment.flag.note && <p>{assignment.flag.note}</p>}
                <small>{assignment.flag.author} · {formatTimestamp(assignment.flag.createdAt)} · Awaiting assignment review</small>
              </div>
            </section>
          )}

          {openBlockers.length > 0 && (
            <section className="panel blockers-panel">
              <div className="panel-heading"><div><h2>Open blocker</h2><p>This assignment is waiting on an operational issue</p></div><StatusBadge status="Blocked" /></div>
              {openBlockers.map((blocker) => (
                <div className="blocker-record" key={blocker.id}>
                  <strong>{blocker.category}</strong>
                  <p>{blocker.description}</p>
                  <small>{blocker.author} · Reported {formatTimestamp(blocker.createdAt)}</small>
                </div>
              ))}
            </section>
          )}

          {assignment.blockers.some((blocker) => blocker.status === "Cleared") && (
            <section className="panel blockers-panel cleared-blockers">
              <div className="panel-heading"><div><h2>Blocker history</h2><p>Previously reported operational issues</p></div></div>
              {assignment.blockers.filter((blocker) => blocker.status === "Cleared").map((blocker) => (
                <div className="blocker-record" key={blocker.id}>
                  <strong>{blocker.category} · Cleared</strong>
                  <p>{blocker.description}</p>
                  <small>Reported {formatTimestamp(blocker.createdAt)} · Work resumed {formatTimestamp(blocker.clearedAt)}</small>
                </div>
              ))}
            </section>
          )}

          <section className="panel photos-panel">
            <div className="panel-heading"><div><h2>Report photos</h2><p>Original images supplied with this assignment</p></div><span className="photo-count">{assignment.originalPhotos.length} {assignment.originalPhotos.length === 1 ? "photo" : "photos"}</span></div>
            <div className="report-photo-grid">
              {assignment.originalPhotos.map((photo, index) => {
                const photoName = typeof photo === "string" ? photo : photo.name;
                return (
                <div className={`report-photo report-photo-${index % 4}`} key={photo.id || photoName}>
                  {photo.preview ? (
                    <img className="report-photo-image" src={photo.preview} alt={photoName} />
                  ) : typeof photo !== "string" ? (
                    <span className="photo-scene photo-scene-unavailable">Photo preview unavailable</span>
                  ) : (
                    <span className="photo-scene">
                      <span className="scene-road" /><span className="scene-marking" /><span className="scene-hazard"><AlertTriangle size={23} /></span>
                    </span>
                  )}
                  <span className="report-photo-caption"><span>{photoName}</span><span>Report photo {index + 1}</span></span>
                </div>
                );
              })}
            </div>
          </section>

          <section className="panel timeline-panel">
            <div className="panel-heading"><div><span className="section-kicker">ASSIGNMENT HISTORY</span><h2>Work timeline</h2><p>Worker-side status and operational updates</p></div></div>
            <ol className="assignment-timeline">
              {timeline.map((event) => (
                <li className={`timeline-event timeline-event-${event.kind}`} key={event.id}>
                  <span className="timeline-marker"><span /></span>
                  <div className="timeline-copy">
                    <div className="timeline-heading"><strong>{event.title}</strong><time dateTime={event.createdAt}>{formatTimestamp(event.createdAt)}</time></div>
                    <p>{event.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {!completed && assignment.status !== "Flagged" && (
            <section className="panel progress-panel">
              <div className="panel-heading"><div><h2>Update work</h2><p>Record progress for your team</p></div><span className="panel-heading-icon"><Clock3 size={18} /></span></div>
              {assignment.status === "Assigned" && (
                <div className="workflow-hint">
                  <ShieldCheck size={18} />
                  <p>Review the hazard, then accept the assignment before starting work or reporting an operational blocker.</p>
                </div>
              )}
              {["Accepted", "Blocked"].includes(assignment.status) && (
                <form className="form-stack" onSubmit={handleStartWork}>
                  <label className="field-label" htmlFor="start-note">First progress note <span className="optional-label">(optional)</span></label>
                  <textarea id="start-note" rows="3" value={startNote} onChange={(event) => setStartNote(event.target.value)} placeholder="Add a note about the work you are beginning…" />
                  <div className="form-actions">
                    <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : assignment.status === "Blocked" ? "Mark blocker cleared & resume" : "Start work"}</Button>
                  </div>
                </form>
              )}
              {["In progress", "Blocked"].includes(assignment.status) && (
                <form className="form-stack nested-form" onSubmit={handleProgressNote}>
                  <label className="field-label" htmlFor="progress-note">Progress note <span aria-hidden="true">*</span></label>
                  <textarea id="progress-note" rows="3" required minLength={2} value={progressNote} onChange={(event) => setProgressNote(event.target.value)} placeholder="Record work completed or a relevant site update…" />
                  <div className="form-actions"><Button type="submit" variant="secondary" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Add progress note"}</Button></div>
                </form>
              )}
              {canReportBlocker && (
                <div className="blocker-actions">
                  {!showBlocker ? (
                    <Button variant="secondary" onClick={() => setShowBlocker(true)}><AlertTriangle size={16} /> Report a blocker</Button>
                  ) : (
                    <form className="blocker-form" onSubmit={handleBlocker}>
                      <h3>Report an operational blocker</h3>
                      <label className="field-label" htmlFor="blocker-category">Blocker category <span aria-hidden="true">*</span></label>
                      <select id="blocker-category" value={blockerCategory} onChange={(event) => setBlockerCategory(event.target.value)} required>
                        <option value="">Choose a blocker</option>
                        {blockerCategories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                      </select>
                      <label className="field-label" htmlFor="blocker-description">Description <span aria-hidden="true">*</span></label>
                      <textarea id="blocker-description" rows="3" minLength={5} value={blockerDescription} onChange={(event) => setBlockerDescription(event.target.value)} placeholder="Explain what is preventing the team from proceeding." required />
                      <div className="form-actions"><Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Submitting…" : "Submit blocker"}</Button><Button type="button" variant="secondary" onClick={() => setShowBlocker(false)} disabled={isSubmitting}>Cancel</Button></div>
                    </form>
                  )}
                </div>
              )}
              {assignment.status === "Flagged" && <div className="submitted-note">This assignment is awaiting review before work can continue.</div>}
            </section>
          )}

          {assignment.notes?.length > 0 && (
            <section className="panel notes-panel">
              <div className="panel-heading">
                <div><h2>Internal worker notes</h2><p>Visible to the assigned team only · not shown to reporters</p></div>
              </div>
              <ul className="work-notes">
                {[...assignment.notes].reverse().map((note) => (
                  <li key={note.id}>
                    <span className="note-bullet" />
                    <p>{note.content}<small>{note.author} · {formatTimestamp(note.createdAt)} · Internal</small></p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="detail-side-column">
          <section className="panel location-panel">
            <div className="panel-heading"><div><h2>Location</h2><p>{assignment.area}</p></div></div>
            <AssignmentMap
              assignment={assignment}
              coordinates={coordinates}
              status={mapLocation.status}
              error={mapLocation.error}
            />
            <div className="directions-row">
              <span>
                <Navigation size={16} />
                <span>{coordinates
                  ? mapLocation.status === "approximate"
                    ? `Approx. ${coordinates.latitude}, ${coordinates.longitude}`
                    : `${coordinates.latitude}, ${coordinates.longitude}`
                  : assignment.location}</span>
              </span>
              <a
                className="directions-link"
                href={directionsUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={coordinates ? "Get directions to assignment location" : "Search assignment address on OpenStreetMap"}
              >
                <ArrowUpRight size={16} />
              </a>
            </div>
            <p className="field-help">
              {coordinates
                ? <>{mapLocation.status === "approximate" ? "Approximate match from the report address. " : "Coordinates from the report. "}Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Directions open in Google Maps.</>
                : "Add valid latitude and longitude to the report to display its map location."}
            </p>
          </section>

          {assignment.status === "In progress" && (
            <section className="panel completion-panel">
              <div className="panel-heading"><div><h2>Submit for resolution</h2><p>Share completion details and evidence</p></div><span className="panel-heading-icon"><Upload size={17} /></span></div>
              <form className="form-stack" onSubmit={handleCompletion}>
                <label className="field-label" htmlFor="completion-note">Describe the work completed <span aria-hidden="true">*</span></label>
                <textarea id="completion-note" rows="4" value={completionNote} onChange={(event) => setCompletionNote(event.target.value)} placeholder="What was repaired, cleared, or made safe?" required minLength={10} />
                <PhotoUpload id="before-photos" label="Before photos (optional)" photos={beforePhotos} onChange={setBeforePhotos} />
                <PhotoUpload id="after-photos" label="After photos (required)" photos={afterPhotos} onChange={setAfterPhotos} />
                <p className="completion-info"><ShieldCheck size={16} /> This submits work for admin review; workers cannot close reports.</p>
                <Button type="submit" className="completion-button"><Check size={17} /> Submit work for resolution <ChevronRight size={16} /></Button>
              </form>
            </section>
          )}

          {completed && (
            <section className="panel resolution-panel">
              <span className="resolution-icon"><Check size={19} /></span>
              <h2>
                {assignment.status === "Resolved"
                  ? "Resolution confirmed"
                  : assignment.status === "Cancelled" ? "Assignment cancelled" : "Work submitted"}
              </h2>
              <p>
                {assignment.status === "Resolved"
                  ? "An administrator confirmed the outcome."
                  : assignment.status === "Cancelled"
                    ? "This assignment was cancelled by your team. No further work is expected."
                    : "Submitted for administrator review. The report remains open until the outcome is confirmed."}
              </p>
              {assignment.completionNote && <div className="completion-summary"><strong>Completion notes</strong><p>{assignment.completionNote}</p></div>}
              {(assignment.beforePhotos.length > 0 || assignment.afterPhotos.length > 0) && (
                <div className="evidence-summary">
                  <strong>Evidence selected in the preview</strong>
                  {assignment.beforePhotos.map((photo) => <span key={`before-${photo.name}`}>Before · {photo.name}</span>)}
                  {assignment.afterPhotos.map((photo) => <span key={`after-${photo.name}`}>After · {photo.name}</span>)}
                  <small>Only filenames are retained locally. Image files are not uploaded or persisted.</small>
                </div>
              )}
            </section>
          )}
          {assignment.status === "Flagged" && (
            <section className="panel resolution-panel flag-review-panel">
              <span className="resolution-icon"><AlertTriangle size={19} /></span>
              <h2>Flag submitted</h2>
              <p>The assignment is waiting for review by the responsible team. Work controls remain unavailable while it is flagged.</p>
            </section>
          )}
          {!completed && assignment.status !== "Flagged" && assignment.status !== "In progress" && (
            <section className="panel resolution-panel workflow-panel">
              <span className="resolution-icon"><ShieldCheck size={19} /></span>
              <h2>{assignment.status === "Assigned" ? "Review before accepting" : "Assignment accepted"}</h2>
              <p>{assignment.status === "Assigned" ? "Check the hazard details and location before accepting this work." : "Start work when your team is ready. Report blockers if the assignment cannot proceed."}</p>
            </section>
          )}
          <Link to={completed ? "/assignments/completed" : "/assignments/active"} className="side-back-link">
            <ArrowLeft size={15} /> {completed ? "Back to completed work" : "Back to active assignments"}
          </Link>
        </aside>
      </div>
    </div>
  );
}
