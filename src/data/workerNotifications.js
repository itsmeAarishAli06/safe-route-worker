import { formatDate } from "./assignments.js";

export function getWorkerNotifications(assignments) {
  return assignments
    .flatMap((assignment) => {
      const updates = [];

      if (assignment.flag) {
        updates.push({
          id: `${assignment.id}-flag`,
          assignmentId: assignment.id,
          type: "flagged",
          title: "Assignment flagged for review",
          detail: `${assignment.flag.reason}${assignment.flag.note ? ` · ${assignment.flag.note}` : ""}`,
          createdAt: assignment.flag.createdAt,
        });
      }

      for (const blocker of assignment.blockers || []) {
        if (blocker.status === "Open") {
          updates.push({
            id: blocker.id,
            assignmentId: assignment.id,
            type: "blocked",
            title: "Assignment blocked",
            detail: `${blocker.category} · ${blocker.description}`,
            createdAt: blocker.createdAt,
          });
        }
      }

      if (assignment.status === "Submitted for resolution") {
        updates.push({
          id: `${assignment.id}-resolution`,
          assignmentId: assignment.id,
          type: "review",
          title: "Work awaiting admin review",
          detail: assignment.completionNote || "Your work has been submitted for resolution.",
          createdAt: assignment.submittedAt || assignment.updatedAt || `${assignment.assignedDate}T12:00:00.000Z`,
        });
      }

      return updates;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((item) => ({
      ...item,
      dateLabel: formatDate(item.createdAt.slice(0, 10)),
    }));
}
