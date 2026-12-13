function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function executeReadQuota(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "input must be an object");
  }
  const snapshot: unknown = input.snapshot;
  if (!isRecord(snapshot)) {
    fail("MALFORMED_REQUEST", "snapshot is required and must be an object");
  }
  const nested: unknown =
    snapshot.hubHome !== undefined ? snapshot.hubHome : snapshot.hub_home;
  let source: Record<string, unknown> = snapshot;
  if (nested !== undefined) {
    if (!isRecord(nested)) {
      fail("MALFORMED_REQUEST", "snapshot.hubHome must be an object");
    }
    source = nested;
  }
  const request: Record<string, unknown> = {
    method: "GET",
    path: "/api/hub-home",
    body: null,
  };
  let quotaRaw: unknown;
  if (source.quota !== undefined) {
    quotaRaw = source.quota;
  } else if (source.subscription !== undefined) {
    quotaRaw = source.subscription;
  } else if (source.limits !== undefined || source.credits !== undefined) {
    quotaRaw = {
      limits: source.limits !== undefined ? source.limits : null,
      credits: source.credits !== undefined ? source.credits : null,
    };
  } else {
    quotaRaw = {
      credits: source.credits !== undefined ? source.credits : null,
      history: source.history !== undefined ? source.history : [],
    };
  }
  let quota: Record<string, unknown>;
  if (isRecord(quotaRaw)) {
    quota = { ...quotaRaw };
    if (quota.request === undefined) {
      quota.request = request;
    }
  } else if (quotaRaw === undefined) {
    quota = { value: null, request };
  } else {
    quota = { value: quotaRaw, request };
  }
  let quotaUsage: unknown;
  if (source.quotaUsage !== undefined) {
    quotaUsage = source.quotaUsage;
  } else if (source.fleetQuotas !== undefined) {
    quotaUsage = source.fleetQuotas;
  } else if (source.fleetQuota !== undefined) {
    quotaUsage = source.fleetQuota;
  } else if (source.fleetUsage !== undefined) {
    quotaUsage = source.fleetUsage;
  } else if (source.usage !== undefined) {
    quotaUsage = source.usage;
  } else {
    quotaUsage = {
      credits: source.credits !== undefined ? source.credits : null,
      history: source.history !== undefined ? source.history : [],
      request,
    };
  }
  if (quotaUsage === undefined) {
    quotaUsage = { value: null, request };
  }
  const result: Record<string, unknown> = {
    quota,
    quotaUsage,
  };
  return result;
}
