export async function executeHandleManage(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(`MALFORMED_REQUEST: ${message}`) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("input must be an object");
  }
  const manage = (input as Record<string, unknown>).manage;
  if (manage === undefined || manage === null) {
    fail("manage is required");
  }
  const query: Record<string, string> = {};
  const addScalar = (key: string, value: unknown): void => {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      query[key] = String(value);
    } else {
      fail(`manage.${key} must be a string, number, or boolean`);
    }
  };
  if (typeof manage === "string") {
    if (!manage.trim()) {
      fail("manage must not be empty");
    }
  } else if (typeof manage === "object" && !Array.isArray(manage)) {
    const record = manage as Record<string, unknown>;
    if (Object.keys(record).length === 0) {
      fail("manage must not be empty");
    }
    if (record.method !== undefined) {
      if (typeof record.method !== "string" || record.method.toUpperCase() !== "GET") {
        fail("manage.method must be GET");
      }
    }
    if (record.path !== undefined) {
      if (typeof record.path !== "string" || !record.path.trim()) {
        fail("manage.path must be a non-empty string");
      }
    }
    if (record.url !== undefined) {
      if (typeof record.url !== "string" || !record.url.trim()) {
        fail("manage.url must be a non-empty string");
      }
    }
    if (record.query !== undefined) {
      if (typeof record.query !== "object" || record.query === null || Array.isArray(record.query)) {
        fail("manage.query must be an object");
      }
      const queryRecord = record.query as Record<string, unknown>;
      for (const key of Object.keys(queryRecord)) {
        addScalar(key, queryRecord[key]);
      }
    }
    for (const key of ["hubId", "id", "section", "scope"]) {
      if (record[key] !== undefined && query[key] === undefined) {
        addScalar(key, record[key]);
      }
    }
  } else {
    fail("manage must be a string or an object");
  }
  const queryString = Object.keys(query)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`)
    .join("&");
  const url = queryString ? `/api/hub-home?${queryString}` : "/api/hub-home";
  const manageRequest: Record<string, unknown> = {
    method: "GET",
    path: "/api/hub-home",
    url,
    query,
  };
  return { manageRequest };
}
