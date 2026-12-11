function dateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export const initialAssignments = [
  {
    id: "SR-2841",
    category: "Pothole or damaged road surface",
    title: "Deep pothole in eastbound lane",
    description:
      "A deep pothole has formed in the eastbound lane just before the pedestrian crossing. Its edges are breaking away and drivers are swerving into the next lane to avoid it.",
    location: "1458 Cedar Avenue, near 8th Street",
    area: "North District",
    priority: "High",
    status: "In progress",
    assignedDate: dateOffset(-2),
    dueDate: dateOffset(1),
    team: "Road Maintenance · North",
    reportedAt: "Today, 8:42 AM",
    originalPhotos: ["Road surface at Cedar Avenue"],
    notes: ["Crew dispatched to inspect the damaged surface."],
  },
  {
    id: "SR-2836",
    category: "Non-working traffic light",
    title: "Signal not changing for southbound traffic",
    description:
      "The southbound signal at the Pine Street intersection remains red through multiple cycles. The pedestrian crossing signal appears to be operating normally.",
    location: "Pine Street & 3rd Avenue",
    area: "Central District",
    priority: "Critical",
    status: "Accepted",
    assignedDate: dateOffset(-1),
    dueDate: dateOffset(0),
    team: "Signals & Electrical",
    reportedAt: "Yesterday, 4:18 PM",
    originalPhotos: ["Signal at Pine Street"],
    notes: [],
  },
  {
    id: "SR-2829",
    category: "Damaged sidewalk or curb",
    title: "Raised sidewalk slab near bus stop",
    description:
      "One sidewalk panel is lifted several centimeters at the edge of the bus stop. The uneven surface may catch a wheel or cause pedestrians to trip.",
    location: "220 Willow Road, opposite the library",
    area: "West District",
    priority: "Normal",
    status: "Assigned",
    assignedDate: dateOffset(-1),
    dueDate: dateOffset(4),
    team: "Sidewalk Repair · West",
    reportedAt: "Yesterday, 11:06 AM",
    originalPhotos: ["Raised sidewalk panel"],
    notes: [],
  },
  {
    id: "SR-2818",
    category: "Road debris or obstruction",
    title: "Fallen branch blocking bike lane",
    description:
      "A large branch is obstructing most of the marked bike lane. Cyclists are moving into the traffic lane to pass.",
    location: "Riverside Drive, opposite 62",
    area: "East District",
    priority: "High",
    status: "Submitted for resolution",
    assignedDate: dateOffset(-5),
    dueDate: dateOffset(-1),
    team: "Street Operations · East",
    reportedAt: "Dec 3, 2026 · 9:17 AM",
    originalPhotos: ["Branch across the bike lane"],
    notes: ["Branch cleared and bike lane swept."],
    completionNote: "Removed the branch and cleared remaining debris from the marked lane.",
  },
  {
    id: "SR-2807",
    category: "Broken or missing traffic sign",
    title: "Stop sign turned away from cross street",
    description:
      "The stop sign at the west approach has rotated away from oncoming traffic and is difficult to see.",
    location: "Maple Avenue & 11th Street",
    area: "North District",
    priority: "Normal",
    status: "In progress",
    assignedDate: dateOffset(-3),
    dueDate: dateOffset(-1),
    team: "Signs & Markings · North",
    reportedAt: "Dec 4, 2026 · 2:33 PM",
    originalPhotos: ["Stop sign at Maple Avenue"],
    notes: ["Inspection confirmed the sign bracket is loose."],
  },
  {
    id: "SR-2794",
    category: "Flooding or drainage problem",
    title: "Standing water at curb inlet",
    description:
      "Water is pooling along the curb after light rain. Leaves and sediment may be restricting the nearby storm drain.",
    location: "90 Oak Street, south curb",
    area: "Central District",
    priority: "Low",
    status: "Assigned",
    assignedDate: dateOffset(0),
    dueDate: dateOffset(7),
    team: "Drainage Response",
    reportedAt: "Today, 7:56 AM",
    originalPhotos: ["Water pooling beside curb inlet"],
    notes: [],
  },
  {
    id: "SR-2788",
    category: "Damaged sidewalk or curb",
    title: "Loose curb ramp tactile panel",
    description:
      "The tactile warning panel at the north curb ramp is loose and shifts when stepped on.",
    location: "Lake Boulevard & Park Road",
    area: "West District",
    priority: "Normal",
    status: "Resolved",
    assignedDate: dateOffset(-8),
    dueDate: dateOffset(-3),
    team: "Sidewalk Repair · West",
    reportedAt: "Nov 29, 2026 · 10:28 AM",
    originalPhotos: ["Loose tactile panel"],
    notes: ["Panel was reset and secured."],
    completionNote: "Re-seated the tactile panel and checked the ramp surface.",
  },
  {
    id: "SR-2772",
    category: "Road debris or obstruction",
    title: "Loose gravel at marked crossing",
    description:
      "Loose gravel has collected over the marked crossing and along the kerb edge after nearby utility work.",
    location: "Elm Street, outside Civic Centre",
    area: "Central District",
    priority: "Low",
    status: "Resolved",
    assignedDate: dateOffset(-12),
    dueDate: dateOffset(-8),
    team: "Street Operations · Central",
    reportedAt: "Nov 25, 2026 · 3:02 PM",
    originalPhotos: ["Gravel at marked crossing"],
    notes: ["Area swept and checked for remaining loose material."],
    completionNote: "Swept the crossing and cleared loose gravel from the kerb edge.",
  },
];

const categoryLabels = {
  pothole: "Pothole or damaged road surface",
  sign: "Broken or missing traffic sign",
  traffic_light: "Non-working traffic light",
  sidewalk: "Damaged sidewalk or curb",
  curb: "Damaged sidewalk or curb",
  utility: "Utility issue",
  debris: "Road debris or obstruction",
  drainage: "Flooding or drainage problem",
  structure: "Structural damage",
  construction: "Construction issue",
  other: "Other infrastructure issue",
};

export function formatCategory(category) {
  const value = String(category || "").trim();
  const normalized = value.toLowerCase().replace(/[\s-]+/g, "_");
  return categoryLabels[normalized] || value || "Other infrastructure issue";
}

export const isCompleted = (assignment) =>
  ["Submitted for resolution", "Resolved", "Cancelled"].includes(assignment.status);

export function compareDueDates(a, b) {
  if (!a.dueDate) return b.dueDate ? 1 : 0;
  if (!b.dueDate) return -1;
  return a.dueDate.localeCompare(b.dueDate);
}

export const isOverdue = (assignment) =>
  !isCompleted(assignment)
  && Boolean(assignment.dueDate)
  && new Date(`${assignment.dueDate}T23:59:59`) < new Date();

export function formatDate(value) {
  if (!value) return "Not set";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
