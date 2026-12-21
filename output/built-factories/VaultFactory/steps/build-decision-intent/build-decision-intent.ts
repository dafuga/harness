export async function executeBuildDecisionIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const decision = input.decision;
  if (decision === null || typeof decision !== "object" || Array.isArray(decision)) {
    throw Object.assign(new Error("decision must be an object"), { code: "INVALID_DECISION" });
  }

  const value = decision as Record<string, unknown>;
  if (typeof value.id !== "string" || value.id.length === 0 || typeof value.code !== "string" || value.code.length === 0 || typeof value.expiresAt !== "string" || value.expiresAt.length === 0) {
    throw Object.assign(new Error("decision requires id, code, and expiresAt"), { code: "INVALID_DECISION" });
  }

  const expiresAt = Date.parse(value.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    throw Object.assign(new Error("decision expiresAt must be a valid date"), { code: "INVALID_DECISION" });
  }

  const kind = value.decision ?? value.action ?? value.type;
  if (kind !== "approve" && kind !== "deny") {
    throw Object.assign(new Error("decision must be approve or deny"), { code: "INVALID_DECISION" });
  }

  const decisionIntent = expiresAt > Date.now() ? { id: value.id, code: value.code, decision: kind, expiresAt: value.expiresAt } : null;
  return { decisionIntent };
}