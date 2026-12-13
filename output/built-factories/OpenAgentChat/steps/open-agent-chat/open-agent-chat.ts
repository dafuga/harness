function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function requireNonBlankString(input: Record<string, unknown>, field: string): string {
  const value: unknown = input[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("MISSING_OR_BLANK_FIELD", `Missing or blank field: ${field}`);
  }
  return value as string;
}

export async function executeOpenAgentChat(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MISSING_OR_BLANK_FIELD", "Missing or blank field: agentId");
  }
  const agentId = requireNonBlankString(input, "agentId");
  const itemId = requireNonBlankString(input, "itemId");
  const runId = requireNonBlankString(input, "runId");
  const id = requireNonBlankString(input, "id");
  const text = requireNonBlankString(input, "text");

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(id)) {
    fail("MALFORMED_REQUEST", "Field id must be a valid UUID");
  }

  const runIdPattern = /^[A-Za-z0-9._-]+#[1-9][0-9]*$/;
  if (!runIdPattern.test(runId)) {
    fail("MALFORMED_REQUEST", "Field runId must match computer#positiveNumber");
  }

  if (text.length > 2000) {
    fail("MALFORMED_REQUEST", "Field text must be at most 2000 characters");
  }

  const request: Record<string, unknown> = {
    method: "POST",
    path: "/api/hub-home/chat",
    body: {
      kind: "message",
      question: null,
      id: id,
      agentId: agentId,
      itemId: itemId,
      runId: runId,
      text: text,
    },
  };

  return { request: request };
}
