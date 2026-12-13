function malformed(message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = "MALFORMED_REQUEST";
  return err;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneValue(value: unknown, seen: Set<object>): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (seen.has(value)) {
    throw malformed("MALFORMED_REQUEST: personalScopeRequest contains a circular value");
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => cloneValue(item, seen));
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      out[key] = cloneValue((value as Record<string, unknown>)[key], seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function hasFatalAction(request: Record<string, unknown>): boolean {
  const actions = request["$actions"];
  if (!Array.isArray(actions)) {
    return false;
  }
  for (const action of actions) {
    if (isPlainRecord(action)) {
      if (action["error"] !== undefined || action["fatal"] === true || action["type"] === "error") {
        return true;
      }
    } else if (typeof action === "string" && action.toLowerCase().includes("error")) {
      return true;
    }
  }
  return false;
}

export async function executeHandlePersonalScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isPlainRecord(input)) {
    throw malformed("MALFORMED_REQUEST: input must be an object containing personalScopeRequest");
  }
  const request = input["personalScopeRequest"];
  if (request === undefined || request === null) {
    throw malformed("MALFORMED_REQUEST: personalScopeRequest is required");
  }
  let requestRecord: Record<string, unknown>;
  if (typeof request === "string") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(request);
    } catch {
      throw malformed("MALFORMED_REQUEST: personalScopeRequest string is not valid JSON");
    }
    if (!isPlainRecord(parsed)) {
      throw malformed("MALFORMED_REQUEST: personalScopeRequest must be an object");
    }
    requestRecord = parsed;
  } else if (isPlainRecord(request)) {
    requestRecord = request;
  } else {
    throw malformed("MALFORMED_REQUEST: personalScopeRequest must be an object");
  }
  if (hasFatalAction(requestRecord)) {
    throw malformed("MALFORMED_REQUEST: personalScopeRequest contains a fatal action");
  }
  let source: unknown = requestRecord;
  const unwrapKeys = ["personalScopeResponse", "authorizedResponse", "response"];
  for (const key of unwrapKeys) {
    if (key in requestRecord) {
      if (requestRecord[key] === undefined) {
        throw malformed("MALFORMED_REQUEST: " + key + " must not be undefined");
      }
      source = requestRecord[key];
      break;
    }
  }
  const personalScopeResponse = cloneValue(source, new Set<object>());
  return { personalScopeResponse };
}
