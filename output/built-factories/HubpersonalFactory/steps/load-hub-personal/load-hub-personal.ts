type CodedError = Error & { code: string };

function makeError(code: string, message: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findUnauthorized(value: unknown, depth: number): boolean {
  if (depth > 3) return false;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    return v === "unauthorized" || v === "unauthorised" || v === "forbidden" || v === "denied";
  }
  if (Array.isArray(value)) return value.some((item) => findUnauthorized(item, depth + 1));
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) {
    const lower = key.toLowerCase();
    const field = value[key];
    if ((lower === "authorized" || lower === "authorised" || lower === "isauthorized" || lower === "allowed" || lower === "isallowed" || lower === "permitted" || lower === "ok" || lower === "success") && field === false) return true;
    if (lower === "authorization" && typeof field === "string" && findUnauthorized(field, depth + 1)) return true;
    if ((lower === "status" || lower === "statuscode" || lower === "httpstatus") && (field === 401 || field === 403)) return true;
    if ((lower === "status" || lower === "error" || lower === "code") && typeof field === "string" && findUnauthorized(field, depth + 1)) return true;
    if ((lower === "authorized" || lower === "authorised" || lower === "allowed" || lower === "permitted") && typeof field === "string" && findUnauthorized(field, depth + 1)) return true;
  }
  return false;
}

function findScopeString(value: unknown, depth: number): string | undefined {
  if (depth > 4) return undefined;
  if (typeof value === "string") return value.trim() === "" ? undefined : value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findScopeString(item, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  const byLower: Record<string, unknown> = {};
  for (const key of Object.keys(value)) byLower[key.toLowerCase()] = value[key];
  if (byLower["work"] === true) return "Work";
  if (byLower["personal"] === true) return "Personal";
  const preferred = ["activescope", "activescopeworkpersonal", "currentscope", "scope", "workpersonal", "active", "value", "kind", "mode", "selected", "selection"];
  for (const key of preferred) {
    if (key in byLower) {
      const found = findScopeString(byLower[key], depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function normalizeScope(raw: string): string {
  const normalized = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
  const hasWork = normalized.includes("work");
  const hasPersonal = normalized.includes("personal");
  if (hasWork && hasPersonal) throw makeError("MALFORMED_REQUEST", "Active scope must be either Work or Personal.");
  if (hasWork) return "Work";
  if (hasPersonal) return "Personal";
  throw makeError("MALFORMED_REQUEST", "Active scope must be either Work or Personal.");
}

export async function executeLoadHubPersonal(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input) || Array.isArray(input)) throw makeError("MALFORMED_REQUEST", "Input must be an object containing activeScopeWorkPersonal.");
  const raw = input["activeScopeWorkPersonal"];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) throw makeError("MISSING_ACTIVE_SCOPE", "activeScopeWorkPersonal is required.");
  if (findUnauthorized(raw, 0)) throw makeError("UNAUTHORIZED_RESPONSE", "Supplied hub-personal response is not authorized.");
  if (typeof raw !== "string" && !isRecord(raw) && !Array.isArray(raw)) throw makeError("MALFORMED_REQUEST", "activeScopeWorkPersonal must be a scope string or an authorized response object.");
  const scopeText = findScopeString(raw, 0);
  if (scopeText === undefined) throw makeError("MISSING_ACTIVE_SCOPE", "Supplied hub-personal response does not contain an active scope.");
  const activeScope = normalizeScope(scopeText);
  const hubPersonalRequest: Record<string, unknown> = {
    method: "GET",
    path: "/api/hub-personal",
    url: "/api/hub-personal?scope=" + activeScope,
    scope: activeScope,
    activeScope: activeScope,
    query: { scope: activeScope },
    headers: { Accept: "application/json" }
  };
  return { hubPersonalRequest: hubPersonalRequest, activeScope: activeScope };
}
