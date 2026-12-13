export async function executeHandleAll(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const err = new Error(code) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const hasUnauthorized = (value: unknown, seen: Set<object>): boolean => {
    if (typeof value === "string") {
      return value === "UNAUTHORIZED_RESPONSE_DATA";
    }
    if (value === null || typeof value !== "object") {
      return false;
    }
    if (seen.has(value)) {
      return false;
    }
    seen.add(value);
    if (Array.isArray(value)) {
      return value.some((entry) => hasUnauthorized(entry, seen));
    }
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normalized.includes("unauthorized")) {
        return true;
      }
      if (normalized === "authorized" && entry === false) {
        return true;
      }
      if (normalized === "authorization" && typeof entry === "string" && entry.toLowerCase() === "denied") {
        return true;
      }
      if (hasUnauthorized(entry, seen)) {
        return true;
      }
    }
    return false;
  };
  const cloneValid = (value: unknown, active: Set<object>): unknown => {
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        return fail("MALFORMED_REQUEST");
      }
      return value;
    }
    if (typeof value !== "object") {
      return fail("MALFORMED_REQUEST");
    }
    if (active.has(value)) {
      return fail("MALFORMED_REQUEST");
    }
    active.add(value);
    try {
      if (Array.isArray(value)) {
        return value.map((entry) => cloneValid(entry, active));
      }
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        if (key.length === 0) {
          return fail("MALFORMED_REQUEST");
        }
        out[key] = cloneValid(entry, active);
      }
      return out;
    } finally {
      active.delete(value);
    }
  };
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return fail("MALFORMED_REQUEST");
  }
  if (!("allRequest" in input)) {
    return fail("MALFORMED_REQUEST");
  }
  const allRequest: unknown = input.allRequest;
  if (hasUnauthorized(allRequest, new Set<object>())) {
    return fail("UNAUTHORIZED_RESPONSE_DATA");
  }
  if (allRequest === null || typeof allRequest !== "object" || Array.isArray(allRequest)) {
    return fail("MALFORMED_REQUEST");
  }
  if (Object.keys(allRequest as Record<string, unknown>).length === 0) {
    return fail("MALFORMED_REQUEST");
  }
  const allResult = cloneValid(allRequest, new Set<object>());
  return { allResult };
}
