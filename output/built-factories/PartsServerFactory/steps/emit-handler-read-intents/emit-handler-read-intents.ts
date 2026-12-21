export async function executeEmitHandlerReadIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const scopedRequest = input.scopedRequest;
  if (!scopedRequest || typeof scopedRequest !== "object" || Array.isArray(scopedRequest)) {
    throw Object.assign(new Error("Scoped request is missing"), { code: "SCOPE_DENIED" });
  }

  const request = scopedRequest as Record<string, unknown>;
  if (typeof request.project !== "string" || typeof request.version !== "string" || typeof request.actor !== "string" || typeof request.correlationId !== "string") {
    throw Object.assign(new Error("Scoped request is incomplete"), { code: "SCOPE_DENIED" });
  }
  if (!Array.isArray(request.typedInputRecords)) {
    throw Object.assign(new Error("Handler data is unavailable"), { code: "HANDLER_DATA_UNAVAILABLE" });
  }

  const scope = {
    project: request.project,
    version: request.version,
    actor: request.actor,
    correlationId: request.correlationId,
  };
  const typedIntents = [
    { type: "read_code", method: "GET", endpoint: "/api/explore", scope, typedInputRecords: request.typedInputRecords },
    { type: "read_designs", method: "GET", endpoint: "/api/explore", scope, typedInputRecords: request.typedInputRecords },
    { type: "read_screenshots", method: "GET", endpoint: "/api/explore/screenshot/[file]", scope, typedInputRecords: request.typedInputRecords },
    { type: "read_measurements", method: "GET", endpoint: "/api/explore/measures", scope, typedInputRecords: request.typedInputRecords },
  ];
  return { typedIntents };
}