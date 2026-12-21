export async function executeAcceptTaskChanges(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const authorizedRequest = input["authorized-request"];
  const scopedTaskChanges = input["scoped-task-changes"];

  if (authorizedRequest === undefined || authorizedRequest === null || scopedTaskChanges === undefined || scopedTaskChanges === null) {
    throw Object.assign(new Error("Required input is missing"), { code: "UNAVAILABLE" });
  }

  if (typeof authorizedRequest !== "object" || Array.isArray(authorizedRequest)) {
    throw Object.assign(new Error("Invalid authorized request"), { code: "UNAUTHORIZED" });
  }
  const request = authorizedRequest as Record<string, unknown>;
  if (request.authenticated !== true || request.authorized !== true) {
    throw Object.assign(new Error("Request is not authorized"), { code: "UNAUTHORIZED" });
  }

  const changes = scopedTaskChanges;
  const isValidChange = (value: unknown): boolean => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const record = value as Record<string, unknown>;
    return typeof record.type === "string" && ["create", "update", "delete"].includes(record.type);
  };
  if (Array.isArray(changes)) {
    if (changes.length === 0 || !changes.every(isValidChange)) {
      throw Object.assign(new Error("Invalid task changes"), { code: "INVALID_CHANGE" });
    }
  } else if (!isValidChange(changes)) {
    throw Object.assign(new Error("Invalid task changes"), { code: "INVALID_CHANGE" });
  }

  return { "accepted-changes": changes };
}