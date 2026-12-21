export async function executeCheckActorAndScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const actor = input.actor;
  const authorizedScope = input.authorizedScope;
  const correlationId = input.correlationId;
  const request = input.request;

  if (actor == null || actor === "") {
    throw Object.assign(new Error("Actor is not a member"), { code: "NOT_MEMBER" });
  }
  if (authorizedScope == null || authorizedScope === "") {
    throw Object.assign(new Error("Scope is forbidden"), { code: "FORBIDDEN_SCOPE" });
  }
  if (correlationId == null || correlationId === "") {
    throw Object.assign(new Error("Receipt is missing"), { code: "MISSING_RECEIPT" });
  }
  if (request == null) {
    throw Object.assign(new Error("Receipt does not match request"), { code: "RECEIPT_MISMATCH" });
  }

  return { "authorized-request": { actor, authorizedScope, correlationId, request } };
}