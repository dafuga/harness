export async function executeJournalChangedFields(input: Record<string, unknown>, deps: { claim: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; journal: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; landing: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const decision = input.decision;
  if (!decision || typeof decision !== "object" || Array.isArray(decision)) {
    throw Object.assign(new Error("decision is required"), { code: "INVALID_REQUEST" });
  }
  const request = decision as Record<string, unknown>;
  if (request.action !== "grant-claim" || typeof request.peer !== "string" || typeof request.path !== "string" || typeof request.generation !== "number" || !Number.isFinite(request.generation)) {
    throw Object.assign(new Error("invalid decision"), { code: "INVALID_REQUEST" });
  }
  return { "decision-json": JSON.stringify(request) };
}