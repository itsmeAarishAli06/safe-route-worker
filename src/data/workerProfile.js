const roleLabels = {
  worker: "Worker",
  reporter: "Reporter",
  admin: "Administrator",
};

export function formatWorkerRole(role) {
  if (!role) return "Preview profile";
  const normalized = String(role).trim().toLowerCase();
  return roleLabels[normalized] || normalized.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
