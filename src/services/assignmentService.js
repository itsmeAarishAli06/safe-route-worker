import { initialAssignments } from "../data/assignments.js";

const STORAGE_KEY = "saferoute.worker-assignments.v1";
const STORAGE_VERSION = 1;
const WORKER_NAME = "Jordan Miller";
const allowedStatuses = new Set([
  "Assigned",
  "Accepted",
  "In progress",
  "Blocked",
  "Flagged",
  "Submitted for resolution",
  "Resolved",
]);

export const flagReasons = [
  { value: "Incorrect assignment", label: "Incorrect assignment" },
  { value: "Location inaccessible", label: "Location inaccessible" },
  { value: "Wrong department or authority", label: "Wrong department or authority" },
  { value: "Insufficient information", label: "Insufficient information" },
  { value: "Other assignment problem", label: "Other assignment problem" },
];

export const blockerCategories = [
  { value: "Missing materials", label: "Missing materials" },
  { value: "Missing equipment", label: "Missing equipment" },
  { value: "Location inaccessible", label: "Location inaccessible" },
  { value: "Another authority required", label: "Another authority required" },
  { value: "Additional work required", label: "Additional work required" },
  { value: "Other operational issue", label: "Other operational issue" },
];

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function now() {
  return new Date().toISOString();
}

function createSeedAssignments() {
  return initialAssignments.map((assignment) => ({
    ...assignment,
    flag: null,
    blockers: [],
    beforePhotos: [],
    afterPhotos: [],
    notes: (assignment.notes || []).map((note, index) => (
      typeof note === "string"
        ? {
            id: `${assignment.id}-note-${index + 1}`,
            content: note,
            createdAt: `${assignment.assignedDate}T09:00:00.000Z`,
            author: WORKER_NAME,
            visibility: "internal",
          }
        : note
    )),
  }));
}

function photoMetadata(photos = []) {
  return photos.map((photo) => ({ name: photo.name }));
}

function persistableAssignment(assignment) {
  return {
    id: assignment.id,
    status: assignment.status,
    acceptedAt: assignment.acceptedAt || null,
    flag: assignment.flag || null,
    blockers: assignment.blockers || [],
    notes: (assignment.notes || []).map(({ id, content, createdAt, author, visibility }) => ({
      id,
      content,
      createdAt,
      author,
      visibility,
    })),
    completionNote: assignment.completionNote || "",
    beforePhotos: photoMetadata(assignment.beforePhotos),
    afterPhotos: photoMetadata(assignment.afterPhotos),
    updatedAt: assignment.updatedAt || null,
    submittedAt: assignment.submittedAt || null,
  };
}

function validateSavedData(data) {
  if (!data || data.version !== STORAGE_VERSION || !Array.isArray(data.assignments)) {
    throw new Error("Saved preview data has an unsupported format.");
  }
  const knownIds = new Set(initialAssignments.map((assignment) => assignment.id));
  const seenIds = new Set();
  for (const assignment of data.assignments) {
    if (
      !assignment
      || !knownIds.has(assignment.id)
      || seenIds.has(assignment.id)
      || !allowedStatuses.has(assignment.status)
      || !Array.isArray(assignment.notes)
      || !Array.isArray(assignment.blockers)
      || !Array.isArray(assignment.beforePhotos)
      || !Array.isArray(assignment.afterPhotos)
    ) {
      throw new Error("Saved preview data is invalid.");
    }
    seenIds.add(assignment.id);
  }
}

export function loadAssignments() {
  const seed = createSeedAssignments();
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return { assignments: seed, warning: "" };

    const data = JSON.parse(stored);
    validateSavedData(data);
    const savedById = new Map(data.assignments.map((assignment) => [assignment.id, assignment]));
    return {
      assignments: seed.map((assignment) => ({
        ...assignment,
        ...(savedById.get(assignment.id) || {}),
      })),
      warning: "",
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Browser storage could not be read.";
    return {
      assignments: seed,
      warning: `${detail} Initial sample assignments are shown; changes may not persist until this is resolved.`,
    };
  }
}

export function persistAssignments(assignments) {
  const data = {
    version: STORAGE_VERSION,
    assignments: assignments.map(persistableAssignment),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function updateAssignment(assignments, id, update) {
  const current = assignments.find((assignment) => assignment.id === id);
  if (!current) throw new Error("This assignment could not be found in the preview queue.");
  return assignments.map((assignment) => (
    assignment.id === id ? { ...current, ...update } : assignment
  ));
}

function createNote(content, createdAt = now()) {
  return {
    id: createId(),
    content,
    createdAt,
    author: WORKER_NAME,
    visibility: "internal",
  };
}

export function acceptAssignment(assignments, id) {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (assignment.status !== "Assigned") {
    throw new Error("This assignment is no longer awaiting acceptance.");
  }
  const timestamp = now();
  return updateAssignment(assignments, id, {
    status: "Accepted",
    acceptedAt: timestamp,
    updatedAt: timestamp,
  });
}

export function flagAssignment(assignments, id, reason, note) {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (!flagReasons.some((item) => item.value === reason)) {
    throw new Error("Choose a reason for flagging this assignment.");
  }
  if (["Submitted for resolution", "Resolved", "Flagged"].includes(assignment.status)) {
    throw new Error("This assignment cannot be flagged again in its current state.");
  }
  const timestamp = now();
  return updateAssignment(assignments, id, {
    status: "Flagged",
    flag: { reason, note: note.trim(), createdAt: timestamp, author: WORKER_NAME },
    updatedAt: timestamp,
  });
}

export function startWork(assignments, id, note = "") {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (!["Accepted", "Blocked"].includes(assignment.status)) {
    throw new Error("Accept this assignment before starting work.");
  }

  const timestamp = now();
  const blockers = (assignment.blockers || []).map((blocker, index, list) => (
    index === list.length - 1 && blocker.status === "Open"
      ? { ...blocker, status: "Cleared", clearedAt: timestamp }
      : blocker
  ));
  const notes = note.trim()
    ? [...assignment.notes, createNote(note.trim(), timestamp)]
    : assignment.notes;

  return updateAssignment(assignments, id, {
    status: "In progress",
    blockers,
    notes,
    updatedAt: timestamp,
  });
}

export function addProgressNote(assignments, id, content) {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (!["In progress", "Blocked"].includes(assignment.status)) {
    throw new Error("Start work before adding a progress note.");
  }
  if (content.trim().length < 2) throw new Error("Enter a progress note before saving.");
  const timestamp = now();
  return updateAssignment(assignments, id, {
    notes: [...assignment.notes, createNote(content.trim(), timestamp)],
    updatedAt: timestamp,
  });
}

export function reportBlocker(assignments, id, category, description) {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (!["Accepted", "In progress"].includes(assignment.status)) {
    throw new Error("Accept or start this assignment before reporting an operational blocker.");
  }
  if (!blockerCategories.some((item) => item.value === category)) {
    throw new Error("Choose a blocker category.");
  }
  if (description.trim().length < 5) {
    throw new Error("Add a short description of the blocker.");
  }
  const timestamp = now();
  return updateAssignment(assignments, id, {
    status: "Blocked",
    blockers: [
      ...assignment.blockers,
      {
        id: createId(),
        category,
        description: description.trim(),
        createdAt: timestamp,
        author: WORKER_NAME,
        status: "Open",
      },
    ],
    updatedAt: timestamp,
  });
}

export function submitForResolution(assignments, id, completionNote, beforePhotos, afterPhotos) {
  const assignment = assignments.find((item) => item.id === id);
  if (!assignment) throw new Error("This assignment could not be found in the preview queue.");
  if (assignment.status !== "In progress") {
    throw new Error("Only work in progress can be submitted for resolution.");
  }
  if (completionNote.trim().length < 10) {
    throw new Error("Add a meaningful completion note of at least 10 characters.");
  }
  if (!afterPhotos.length) {
    throw new Error("Add at least one after-work photo as completion evidence.");
  }

  const timestamp = now();
  return updateAssignment(assignments, id, {
    status: "Submitted for resolution",
    completionNote: completionNote.trim(),
    beforePhotos: photoMetadata(beforePhotos),
    afterPhotos: photoMetadata(afterPhotos),
    notes: [
      ...assignment.notes,
      createNote("Work submitted for administrator review.", timestamp),
    ],
    submittedAt: timestamp,
    updatedAt: timestamp,
  });
}
