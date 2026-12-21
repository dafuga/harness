export async function executeCheckRestoreTarget(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "verified-snapshot") || !Object.prototype.hasOwnProperty.call(input, "target-store")) {
    throw Object.assign(new Error("Missing required input"), { code: "CORRUPT" });
  }

  const snapshot = input["verified-snapshot"];
  const target = input["target-store"];
  if (!snapshot || typeof snapshot !== "object" || !target || typeof target !== "object") {
    throw Object.assign(new Error("Invalid restore input"), { code: "CORRUPT" });
  }

  const targetRecord = target as Record<string, unknown>;
  const collections = ["items", "ops", "notes", "machines", "runs", "drafts"];
  const hasContents = collections.some((key) => {
    const value = targetRecord[key];
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null;
  }) || ["pending", "pendingState", "pending-state", "nativeSnapshot", "native-snapshot", "snapshot"].some((key) => {
    const value = targetRecord[key];
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === "object") return Object.keys(value).length > 0;
    return value !== undefined && value !== null && value !== false;
  });

  if (hasContents) throw Object.assign(new Error("Target store is not empty"), { code: "TARGET_NOT_EMPTY" });

  const verified = snapshot as Record<string, unknown>;
  if (verified.formatVersion !== 1 || typeof verified.cadence !== "string" || typeof verified.sequence !== "number" || typeof verified.hash !== "string" || !Array.isArray(verified.tables)) {
    throw Object.assign(new Error("Corrupt verified snapshot"), { code: "CORRUPT" });
  }

  return { "restore-eligibility": { eligible: true } };
}