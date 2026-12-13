export async function executeHandleOpenChat3(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function cloneValue(value: unknown): unknown {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value)) as unknown;
  }
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "input must be an object containing openChat3Request");
  }
  const unauthorizedKeys = new Set([
    "openchat3apirequest",
    "apirequest",
    "apiresponse",
    "responsedata",
    "rawresponse",
    "unauthorizedresponsedata",
    "response",
    "accesstoken",
    "refreshtoken",
    "idtoken",
    "apikey",
    "password",
    "secret",
    "authorization",
    "outputdata",
  ]);
  function normalizeKey(key: string): string {
    return key.toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  function containsUnauthorized(value: unknown): boolean {
    if (Array.isArray(value)) return value.some((item) => containsUnauthorized(item));
    if (!isRecord(value)) return false;
    for (const [key, nested] of Object.entries(value)) {
      const normalized = normalizeKey(key);
      if (unauthorizedKeys.has(normalized) || normalized.includes("responsedata") || normalized.includes("unauthorized")) {
        return true;
      }
      if (containsUnauthorized(nested)) return true;
    }
    return false;
  }
  for (const key of Object.keys(input)) {
    if (key === "openChat3Request" || key === "mock") continue;
    const normalized = normalizeKey(key);
    if (unauthorizedKeys.has(normalized) || normalized.includes("responsedata") || normalized.includes("unauthorized")) {
      fail("UNAUTHORIZED_RESPONSE_DATA", "input contains unauthorized response data");
    }
  }
  const request: unknown = input["openChat3Request"];
  if (!isRecord(request)) {
    fail("MALFORMED_REQUEST", "openChat3Request must be an object");
  }
  if (containsUnauthorized(request)) {
    fail("UNAUTHORIZED_RESPONSE_DATA", "openChat3Request contains unauthorized response data");
  }
  const aliases = ["message", "prompt", "text", "content", "query", "question"];
  let message: string | undefined;
  let usedAlias = "";
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(request, alias)) {
      const candidate: unknown = request[alias];
      if (typeof candidate !== "string" || candidate.trim() === "") {
        fail("MALFORMED_REQUEST", "openChat3Request message field must be a non-empty string");
      }
      message = candidate;
      usedAlias = alias;
      break;
    }
  }
  if (message === undefined) {
    fail("MALFORMED_REQUEST", "openChat3Request must contain a message");
  }
  const idFields = ["conversationId", "sessionId", "threadId", "hubId", "pageId", "chatId"];
  for (const field of idFields) {
    if (Object.prototype.hasOwnProperty.call(request, field)) {
      const candidate: unknown = request[field];
      if (typeof candidate !== "string" || candidate.trim() === "") {
        fail("MALFORMED_REQUEST", "openChat3Request identifier fields must be non-empty strings");
      }
    }
  }
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(request)) {
    if (key === usedAlias) continue;
    let copied: unknown;
    try {
      copied = cloneValue(value);
    } catch {
      fail("MALFORMED_REQUEST", "openChat3Request must contain JSON-serializable data");
    }
    body[key] = copied;
  }
  body["message"] = (message as string).trim();
  if (body["operation"] === undefined) body["operation"] = "openChat3";
  const openChat3ApiRequest: Record<string, unknown> = {
    method: "POST",
    path: "/api/hub-home/chat",
    url: "/api/hub-home/chat",
    headers: { "content-type": "application/json" },
    body,
  };
  return { openChat3ApiRequest };
}
