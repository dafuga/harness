export async function executeHandleWorkScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Missing required input: workScopeRequest");
  }
  const rawRequest: unknown = (input as Record<string, unknown>).workScopeRequest;
  if (rawRequest === undefined || rawRequest === null) {
    fail("Missing required input: workScopeRequest");
  }
  let container: unknown = rawRequest;
  if (typeof rawRequest === "string") {
    try {
      container = JSON.parse(rawRequest);
    } catch {
      fail("workScopeRequest must be a valid object");
    }
  }
  if (!container || typeof container !== "object" || Array.isArray(container)) {
    fail("workScopeRequest must be an object");
  }
  const request = container as Record<string, unknown>;
  const methodValue = request.method ?? request.httpMethod;
  if (methodValue !== undefined && (typeof methodValue !== "string" || methodValue.trim().toUpperCase() !== "GET")) {
    fail("workScopeRequest method must be GET for /api/hub-home");
  }
  const pathValue = request.path ?? request.url ?? request.endpoint ?? request.route;
  if (pathValue !== undefined) {
    if (typeof pathValue !== "string" || pathValue.trim().length === 0) {
      fail("workScopeRequest path must be a non-empty string");
    }
    const cleanPath = String(pathValue).split("?")[0].split("#")[0];
    if (!cleanPath.endsWith("/api/hub-home")) {
      fail("workScopeRequest path must be /api/hub-home");
    }
  }
  const authorizedKeys = ["authorizedResponse", "authorizedData", "hubHome", "response", "payload", "data", "body", "result"];
  let authorized: unknown;
  let hasAuthorized = false;
  for (const key of authorizedKeys) {
    if (Object.prototype.hasOwnProperty.call(request, key) && request[key] !== undefined) {
      authorized = request[key];
      hasAuthorized = true;
      break;
    }
  }
  let status = 200;
  let data: unknown;
  if (hasAuthorized) {
    if (authorized !== null && typeof authorized === "object" && !Array.isArray(authorized)) {
      const envelope = authorized as Record<string, unknown>;
      if (typeof envelope.status === "number") {
        status = envelope.status;
      }
      if (Object.prototype.hasOwnProperty.call(envelope, "body") && (Object.prototype.hasOwnProperty.call(envelope, "status") || Object.keys(envelope).length <= 3)) {
        data = envelope.body;
      } else if (Object.prototype.hasOwnProperty.call(envelope, "data") && Object.prototype.hasOwnProperty.call(envelope, "status")) {
        data = envelope.data;
      } else {
        data = authorized;
      }
    } else {
      data = authorized;
    }
  } else {
    const remainder: Record<string, unknown> = {};
    for (const key of Object.keys(request)) {
      if (key !== "method" && key !== "httpMethod" && key !== "path" && key !== "url" && key !== "endpoint" && key !== "route") {
        remainder[key] = request[key];
      }
    }
    data = remainder;
  }
  if (data === undefined) {
    data = null;
  }
  const workScopeResponse = {
    method: "GET",
    path: "/api/hub-home",
    status,
    ok: status >= 200 && status < 300,
    data,
  };
  return { workScopeResponse };
}
