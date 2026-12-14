function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadPartsList(input: Record<string, unknown>, deps: { projects: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedErrors = new Set<string>(["MALFORMED_REQUEST", "UNAUTHENTICATED", "UNAUTHORIZED", "NOT_FOUND", "RATE_LIMITED", "UNAVAILABLE"]);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "input must be an object");
  }
  const projectId: unknown = input["projectId"];
  if (typeof projectId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
    fail("MALFORMED_REQUEST", "projectId must be a UUID");
  }
  const kind: unknown = input["kind"];
  if (kind !== "pages" && kind !== "components" && kind !== "factories") {
    fail("MALFORMED_REQUEST", "kind must be pages, components, or factories");
  }
  const kindValue: string = kind;
  let commitValue: string | undefined = undefined;
  const commitInput: unknown = input["commit"];
  if (commitInput !== undefined && commitInput !== null) {
    if (typeof commitInput !== "string" || !/^[0-9a-f]{40}$/i.test(commitInput)) {
      fail("MALFORMED_REQUEST", "commit must be a 40-character hex string when present");
    }
    commitValue = commitInput;
  }
  if (!deps || typeof deps.projects !== "function") {
    fail("UNAVAILABLE", "projects dependency is unavailable");
  }
  const request: Record<string, unknown> = { operation: "readPartsList", projectId: projectId, kind: kindValue };
  if (commitValue !== undefined) {
    request["commit"] = commitValue;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.projects("read", request);
  } catch (err: unknown) {
    if (err instanceof Error) {
      const code: unknown = (err as Error & { code?: unknown }).code;
      if (typeof code === "string" && allowedErrors.has(code)) {
        throw err;
      }
      fail("UNAVAILABLE", err.message ? err.message : "projects read failed");
    }
    fail("UNAVAILABLE", "projects read failed");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail("UNAVAILABLE", "projects read returned an invalid reply");
  }
  const items: unknown = reply["items"];
  if (!Array.isArray(items)) {
    fail("UNAVAILABLE", "projects read reply must contain an items array");
  }
  const replyCommit: unknown = reply["commit"];
  let commitOut: unknown = null;
  if (typeof replyCommit === "string" && replyCommit.length > 0) {
    commitOut = replyCommit;
  } else if (commitValue !== undefined) {
    commitOut = commitValue;
  } else if (typeof replyCommit === "string") {
    commitOut = replyCommit;
  }
  const result: Record<string, unknown> = { commit: commitOut, kind: kindValue, items: items };
  return result;
}
