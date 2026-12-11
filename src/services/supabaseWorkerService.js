import { supabase, storageBucket } from "./supabaseClient.js";
import { blockerCategories, flagReasons } from "./assignmentService.js";

const assignmentSelect = [
  "id",
  "report_id",
  "worker_id",
  "assigned_by",
  "due_date",
  "status",
  "created_at",
  "updated_at",
  "report:reports(id,title,category,description,address,directions,priority,status,created_at,updated_at,latitude,longitude,affects_traffic,injury_reported)",
].join(",");

const eventPrefix = "[[saferoute-worker:";
const normalizedStatuses = new Map([
  ["assigned", "Assigned"],
  ["accepted", "Accepted"],
  ["in progress", "In progress"],
  ["blocked", "Blocked"],
  ["flagged", "Flagged"],
  ["submitted for resolution", "Submitted for resolution"],
  ["resolved", "Resolved"],
  ["completed", "Resolved"],
  ["cancelled", "Cancelled"],
]);
const allowedPriorities = new Set(["Critical", "High", "Normal", "Low"]);
const databaseStatuses = new Map([
  ["Accepted", "accepted"],
  ["In progress", "in_progress"],
  ["Blocked", "blocked"],
  ["Flagged", "flagged"],
  ["Submitted for resolution", "submitted_for_resolution"],
]);
const allowedFlagReasons = new Set(flagReasons.map((item) => item.value));
const allowedBlockerCategories = new Set(blockerCategories.map((item) => item.value));

class PartialWorkerWriteError extends Error {}

function assertSupabase() {
  if (!supabase) throw new Error("Supabase is not configured.");
}

function requireData(data, message) {
  if (!data) throw new Error(message);
  return data;
}

function normalizeStatus(status) {
  const normalized = String(status || "").trim().replace(/[_-]+/g, " ").toLowerCase();
  const label = normalizedStatuses.get(normalized);
  if (!label) throw new Error(`Unsupported assignment status "${status}". Ask your team to confirm the status vocabulary used in assignments.status.`);
  return label;
}

function encodeWorkerEvent(type, payload) {
  const summaries = {
    accepted: "Assignment accepted.",
    started: "Work started.",
    flag: `Assignment flagged · ${payload.reason}${payload.note ? ` — ${payload.note}` : ""}`,
    blocker: `Blocker reported · ${payload.category} — ${payload.description}`,
    "blocker-cleared": "Reported blocker cleared; work resumed.",
    completion: `Work submitted for resolution · ${payload.content}`,
    note: payload.content,
  };
  return `${summaries[type] || "Worker update."}\n${eventPrefix}${type}]]\n${JSON.stringify(payload)}`;
}

function decodeWorkerMessage(message) {
  const markerStart = message.indexOf(eventPrefix);
  if (markerStart < 0) {
    return { type: "note", content: message };
  }
  const markerEnd = message.indexOf("]]\n", markerStart);
  if (markerEnd < 0) return { type: "note", content: message };

  const type = message.slice(markerStart + eventPrefix.length, markerEnd);
  try {
    const payload = JSON.parse(message.slice(markerEnd + 3));
    return {
      type,
      ...payload,
      content: payload.content || message.slice(0, markerStart).trim(),
    };
  } catch {
    return { type: "note", content: message };
  }
}

async function loadPhotos(reportIds, assignments) {
  if (!reportIds.length) return new Map();
  const { data, error } = await supabase
    .from("report_photos")
    .select("id, report_id, assignment_id, photo_phase, uploaded_by, storage_path, original_filename, mime_type, byte_size, sort_order")
    .in("report_id", reportIds)
    .order("sort_order", { ascending: true });

  if (error) throw new Error(`Could not load report photos: ${error.message}`);
  const byAssignment = new Map(assignments.map((item) => [item.id, []]));
  const assignmentsByReport = new Map();
  for (const assignment of assignments) {
    const reportAssignments = assignmentsByReport.get(assignment.report_id) || [];
    reportAssignments.push(assignment);
    assignmentsByReport.set(assignment.report_id, reportAssignments);
  }

  for (const photo of data || []) {
    const storagePath = photo.storage_path || "";
    const reportAssignments = assignmentsByReport.get(photo.report_id) || [];
    const pathAssignment = reportAssignments.find((assignment) => (
      storagePath.startsWith(`worker-evidence/${photo.report_id}/${assignment.id}/`)
    ));
    const evidenceAssignment = photo.assignment_id
      ? reportAssignments.find((assignment) => assignment.id === photo.assignment_id)
      : pathAssignment;
    const evidencePhase = evidenceAssignment
      ? storagePath.slice(`worker-evidence/${photo.report_id}/${evidenceAssignment.id}/`.length).split("/")[0]
      : "";
    const isWorkerEvidence = storagePath.startsWith(`worker-evidence/${photo.report_id}/`);
    const targetAssignments = evidenceAssignment
      ? [evidenceAssignment]
      : isWorkerEvidence ? [] : reportAssignments;
    if (!targetAssignments.length) continue;
    const item = {
      ...photo,
      phase: ["before", "after"].includes(photo.photo_phase)
        ? photo.photo_phase
        : ["before", "after"].includes(evidencePhase) ? evidencePhase : "report",
      name: photo.original_filename || storagePath.split("/").pop() || "Report photo",
      preview: "",
    };

    if (storageBucket) {
      const { data: signed, error: signingError } = await supabase.storage
        .from(storageBucket)
        .createSignedUrl(photo.storage_path, 3600);
      if (signingError) throw new Error(`Could not open photo "${item.name}": ${signingError.message}`);
      item.preview = signed.signedUrl;
    }

    for (const assignment of targetAssignments) {
      byAssignment.get(assignment.id).push(item);
    }
  }
  return byAssignment;
}

function mapAssignment(row, profile, photos, messages) {
  const report = requireData(row.report, `Report details for assignment ${row.id} are unavailable.`);
  const activity = messages
    .filter((message) => message.report_id === row.report_id)
    .map((message) => ({
      id: message.id,
      assignmentId: message.assignment_id || "",
      content: message.message,
      createdAt: message.created_at,
      author: message.sender_label || profile.full_name || "Worker",
      visibility: "internal",
      ...decodeWorkerMessage(message.message),
    }))
    .filter((message) => !message.assignmentId || message.assignmentId === row.id)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  const blockers = [];
  let flag = null;
  let completionNote = "";

  for (const item of activity) {
    if (item.type === "flag") {
      flag = {
        reason: item.reason,
        note: item.note || "",
        createdAt: item.createdAt,
        author: item.author,
      };
    } else if (item.type === "blocker") {
      blockers.push({
        id: item.id,
        category: item.category,
        description: item.description,
        createdAt: item.createdAt,
        author: item.author,
        status: "Open",
      });
    } else if (item.type === "blocker-cleared") {
      const blocker = blockers.find((candidate) => candidate.id === item.blockerId);
      if (blocker) {
        blocker.status = "Cleared";
        blocker.clearedAt = item.createdAt;
      }
    } else if (item.type === "completion") {
      completionNote = item.content;
    }
  }

  const reportPhotos = photos.filter((photo) => photo.phase === "report");
  const beforePhotos = photos.filter((photo) => photo.phase === "before");
  const afterPhotos = photos.filter((photo) => photo.phase === "after");
  const status = normalizeStatus(row.status);
  const priority = [...allowedPriorities].find(
    (item) => item.toLowerCase() === String(report.priority || "").trim().toLowerCase(),
  );
  if (!priority) {
    throw new Error(`Unsupported report priority "${report.priority}" for ${row.id}. Use Critical, High, Normal, or Low.`);
  }
  const acceptedAt = activity.find((item) => item.type === "accepted")?.createdAt || null;
  const submittedAt = activity.find((item) => item.type === "completion")?.createdAt || null;

  return {
    id: row.id,
    reportId: row.report_id,
    category: report.category,
    title: report.title,
    description: report.description,
    location: report.address,
    area: "Service area not provided",
    priority,
    status,
    assignedDate: (row.created_at || report.created_at || new Date().toISOString()).slice(0, 10),
    dueDate: row.due_date,
    team: "Your assigned work",
    reportedAt: report.created_at || "",
    directions: report.directions || "",
    latitude: report.latitude,
    longitude: report.longitude,
    affectsTraffic: report.affects_traffic,
    injuryReported: report.injury_reported,
    originalPhotos: reportPhotos,
    notes: activity.filter((item) => item.type === "note"),
    startedAt: activity.find((item) => item.type === "started")?.createdAt || null,
    blockers,
    flag,
    completionNote,
    beforePhotos,
    afterPhotos,
    acceptedAt,
    submittedAt,
    updatedAt: row.updated_at,
    workerName: profile.full_name || "Worker",
  };
}

export async function loadWorkerAssignments(profile) {
  assertSupabase();
  const { data: assignmentRows, error: assignmentError } = await supabase
    .from("assignments")
    .select(assignmentSelect)
    .eq("worker_id", profile.id)
    .order("due_date", { ascending: true });

  if (assignmentError) throw new Error(`Could not load your assignments: ${assignmentError.message}`);
  const rows = assignmentRows || [];
  if (!rows.length) return [];

  const reportIds = [...new Set(rows.map((row) => row.report_id))];
  const [{ data: messages, error: messageError }, photosByReport] = await Promise.all([
    supabase
      .from("report_messages")
      .select("id, report_id, assignment_id, sender_id, sender_role, sender_label, message, is_internal, created_at")
      .in("report_id", reportIds)
      .eq("is_internal", true)
      .eq("sender_id", profile.id)
      .order("created_at", { ascending: true }),
    loadPhotos(reportIds, rows),
  ]);

  if (messageError) throw new Error(`Could not load internal worker notes: ${messageError.message}`);
  return rows.map((row) => mapAssignment(
    row,
    profile,
    photosByReport.get(row.id) || [],
    messages || [],
  ));
}

async function loadCurrentAssignment(profile, id) {
  const { data, error } = await supabase
    .from("assignments")
    .select(assignmentSelect)
    .eq("id", id)
    .eq("worker_id", profile.id)
    .maybeSingle();
  if (error) throw new Error(`Could not verify assignment access: ${error.message}`);
  return requireData(data, "This assignment is not available to your worker account.");
}

async function updateAssignmentStatus(profile, row, nextStatus, event) {
  const databaseStatus = databaseStatuses.get(nextStatus);
  if (!databaseStatus) throw new Error(`Unsupported worker status update "${nextStatus}".`);
  const messages = (Array.isArray(event) ? event : [event])
    .filter(Boolean)
    .map((message) => prepareInternalMessage(profile, row.report_id, message, row.id));

  const { data, error } = await supabase
    .from("assignments")
    .update({ status: databaseStatus, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("worker_id", profile.id)
    .eq("status", row.status)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Could not update the assignment status: ${error.message}`);
  requireData(data, "The assignment changed in another session. Refresh and try again.");
  for (const message of messages) {
    try {
      await persistInternalMessage(message);
    } catch (insertError) {
      const detail = insertError instanceof Error ? insertError.message : "The private activity message could not be saved.";
      throw new PartialWorkerWriteError(`Assignment state was saved, but its private activity message failed: ${detail}`);
    }
  }
}

function prepareInternalMessage(profile, reportId, message, assignmentId) {
  const { type, ...payload } = decodeWorkerMessage(message);
  const assignmentMessage = encodeWorkerEvent(type, { ...payload, assignmentId });
  if ([...assignmentMessage].length > 2000) {
    throw new Error("This worker update is too long to save. Shorten it to fit the 2,000-character database limit.");
  }
  return {
    report_id: reportId,
    assignment_id: assignmentId,
    sender_id: profile.id,
    sender_role: "worker",
    sender_label: profile.full_name || "Worker",
    message: assignmentMessage,
    is_internal: true,
  };
}

async function persistInternalMessage(message) {
  const { error } = await supabase.from("report_messages").insert(message);
  if (error) {
    throw new Error(`Could not save the private worker activity: ${error.message}`);
  }
}

async function insertInternalMessage(profile, reportId, message, assignmentId) {
  await persistInternalMessage(prepareInternalMessage(profile, reportId, message, assignmentId));
}

function requireState(row, allowed, action) {
  const status = normalizeStatus(row.status);
  if (!allowed.includes(status)) throw new Error(`Cannot ${action} while this assignment is "${status}".`);
  return status;
}

async function loadOpenBlockerEvents(profile, row) {
  const { data, error } = await supabase
    .from("report_messages")
    .select("id, message, created_at")
    .eq("report_id", row.report_id)
    .eq("assignment_id", row.id)
    .eq("is_internal", true)
    .eq("sender_id", profile.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not check the assignment's open blockers: ${error.message}`);

  const blockers = [];
  for (const message of data || []) {
    const event = decodeWorkerMessage(message.message);
    if (event.type === "blocker") blockers.push({ id: message.id, open: true });
    if (event.type === "blocker-cleared") {
      const blocker = blockers.find((item) => item.id === event.blockerId);
      if (blocker) blocker.open = false;
    }
  }
  return blockers.filter((blocker) => blocker.open).map((blocker) => (
    encodeWorkerEvent("blocker-cleared", { blockerId: blocker.id })
  ));
}

async function persistWorkerOperation(profile, operation, id, args) {
  assertSupabase();
  const row = await loadCurrentAssignment(profile, id);
  const currentStatus = requireState(row, ["Assigned", "Accepted", "In progress", "Blocked", "Flagged", "Submitted for resolution", "Resolved", "Cancelled"], "update");
  const [first, second, third] = args;

  if (operation === "accept") {
    requireState(row, ["Assigned"], "accept");
    await updateAssignmentStatus(profile, row, "Accepted", encodeWorkerEvent("accepted", {}));
  } else if (operation === "flag") {
    requireState(row, ["Assigned", "Accepted", "In progress", "Blocked"], "flag");
    if (!allowedFlagReasons.has(first)) throw new Error("Choose a valid reason for flagging this assignment.");
    await updateAssignmentStatus(profile, row, "Flagged", encodeWorkerEvent("flag", { reason: first, note: second.trim() }));
  } else if (operation === "start") {
    requireState(row, ["Accepted", "Blocked"], "start work");
    const events = [encodeWorkerEvent("started", {})];
    if (first.trim()) events.push(encodeWorkerEvent("note", { content: first.trim() }));
    if (currentStatus === "Blocked") events.unshift(...await loadOpenBlockerEvents(profile, row));
    await updateAssignmentStatus(profile, row, "In progress", events);
  } else if (operation === "addNote") {
    requireState(row, ["In progress", "Blocked"], "add a progress note");
    if (first.trim().length < 2) throw new Error("Enter a progress note before saving.");
    await insertInternalMessage(profile, row.report_id, encodeWorkerEvent("note", { content: first.trim() }), row.id);
  } else if (operation === "reportBlocker") {
    requireState(row, ["Accepted", "In progress"], "report a blocker");
    if (!allowedBlockerCategories.has(first) || second.trim().length < 5) throw new Error("Choose a valid blocker category and add a useful description.");
    await updateAssignmentStatus(profile, row, "Blocked", encodeWorkerEvent("blocker", {
      category: first,
      description: second.trim(),
    }));
  } else if (operation === "submit") {
    requireState(row, ["In progress"], "submit work for resolution");
    const completionNote = first.trim();
    const beforePhotos = second;
    const afterPhotos = third;
    if (completionNote.length < 10) throw new Error("Add a meaningful completion note of at least 10 characters.");
    if (!afterPhotos.length) throw new Error("Add at least one after-work photo as completion evidence.");
    if (!storageBucket) throw new Error("Photo uploads are not configured. Set VITE_SUPABASE_STORAGE_BUCKET to your team's approved private evidence bucket.");

    const uploadedEvidence = await uploadCompletionEvidence(profile, row, beforePhotos, afterPhotos);
    try {
      await updateAssignmentStatus(
        profile,
        row,
        "Submitted for resolution",
        encodeWorkerEvent("completion", { content: completionNote }),
      );
    } catch (error) {
      if (!(error instanceof PartialWorkerWriteError)) {
        await removeUploadedEvidence(uploadedEvidence);
      }
      throw error;
    }
  } else {
    throw new Error(`Unknown worker operation "${operation}".`);
  }

  return currentStatus;
}

function safeFilename(filename) {
  return filename.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(-100) || "photo";
}

async function uploadCompletionEvidence(profile, assignment, beforePhotos, afterPhotos) {
  const files = [
    ...beforePhotos.filter((photo) => photo.file).map((photo) => ({ photo, phase: "before" })),
    ...afterPhotos.filter((photo) => photo.file).map((photo) => ({ photo, phase: "after" })),
  ];
  const uploadedPaths = [];
  const insertedRows = [];
  let metadataInserted = false;

  try {
    for (const { photo, phase } of files) {
      const path = `worker-evidence/${assignment.report_id}/${assignment.id}/${phase}/${crypto.randomUUID()}-${safeFilename(photo.name)}`;
      const { error } = await supabase.storage.from(storageBucket).upload(path, photo.file, {
        contentType: photo.file.type,
        upsert: false,
      });
      if (error) throw new Error(`Could not upload "${photo.name}": ${error.message}`);
      uploadedPaths.push(path);
      insertedRows.push({
        report_id: assignment.report_id,
        assignment_id: assignment.id,
        photo_phase: phase,
        uploaded_by: profile.id,
        storage_path: path,
        original_filename: photo.name,
        mime_type: photo.file.type,
        byte_size: photo.file.size,
        sort_order: insertedRows.length,
      });
    }

    if (!insertedRows.length && !afterPhotos.some((photo) => photo.storage_path)) {
      throw new Error("Choose at least one new after-work photo before submitting.");
    }

    if (insertedRows.length) {
      const { error } = await supabase.from("report_photos").insert(insertedRows);
      if (error) throw new Error(`Files uploaded but photo metadata could not be saved: ${error.message}`);
      metadataInserted = true;
    }
    return { uploadedPaths, metadataInserted };
  } catch (error) {
    const cleanupErrors = await removeUploadedEvidence({ uploadedPaths, metadataInserted });
    const message = error instanceof Error ? error.message : "The evidence upload failed.";
    if (cleanupErrors.length) {
      throw new Error(`${message} Cleanup also failed: ${cleanupErrors.join("; ")}`);
    }
    throw error;
  }
}

async function removeUploadedEvidence({ uploadedPaths, metadataInserted }) {
  const cleanupErrors = [];
  if (metadataInserted && uploadedPaths.length) {
    const { error } = await supabase
      .from("report_photos")
      .delete()
      .in("storage_path", uploadedPaths);
    if (error) cleanupErrors.push(error.message);
  }
  if (uploadedPaths.length) {
    const { error } = await supabase.storage.from(storageBucket).remove(uploadedPaths);
    if (error) cleanupErrors.push(error.message);
  }
  return cleanupErrors;
}

export async function runSupabaseWorkerOperation(profile, operation, id, ...args) {
  await persistWorkerOperation(profile, operation, id, args);
  return loadWorkerAssignments(profile);
}
