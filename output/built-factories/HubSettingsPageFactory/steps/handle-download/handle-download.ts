export async function executeHandleDownload(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST: input must be an object containing download");
  }
  const download: unknown = (input as Record<string, unknown>)["download"];
  if (download === undefined || download === null) {
    fail("MALFORMED_REQUEST: download is required");
  }
  let query: Record<string, unknown> | undefined;
  let headers: Record<string, unknown> | undefined;
  if (typeof download === "string") {
    if (download.trim().length === 0) {
      fail("MALFORMED_REQUEST: download must not be empty");
    }
    const queryIndex = download.indexOf("?");
    if (queryIndex >= 0) {
      const parsed: Record<string, unknown> = {};
      const params = new URLSearchParams(download.slice(queryIndex + 1));
      params.forEach((value, key) => { parsed[key] = value; });
      if (Object.keys(parsed).length > 0) query = parsed;
    }
  } else if (typeof download === "object" && !Array.isArray(download)) {
    const record = download as Record<string, unknown>;
    if (Object.keys(record).length === 0) {
      fail("MALFORMED_REQUEST: download must not be empty");
    }
    const rawQuery = record["query"] ?? record["params"];
    if (rawQuery !== undefined) {
      if (!rawQuery || typeof rawQuery !== "object" || Array.isArray(rawQuery)) {
        fail("MALFORMED_REQUEST: download query must be an object");
      }
      query = { ...(rawQuery as Record<string, unknown>) };
    }
    const rawHeaders = record["headers"];
    if (rawHeaders !== undefined) {
      if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) {
        fail("MALFORMED_REQUEST: download headers must be an object");
      }
      headers = { ...(rawHeaders as Record<string, unknown>) };
    }
    const methodValue = record["method"];
    if (methodValue !== undefined && (typeof methodValue !== "string" || methodValue.toUpperCase() !== "GET")) {
      fail("MALFORMED_REQUEST: download method must be GET");
    }
  } else {
    fail("MALFORMED_REQUEST: download must be a string or an object");
  }
  const downloadRequest: Record<string, unknown> = {
    method: "GET",
    path: "/api/hub-home",
    endpoint: "/api/hub-home",
    url: "/api/hub-home",
  };
  if (query && Object.keys(query).length > 0) {
    downloadRequest["query"] = query;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const encoded = params.toString();
    if (encoded.length > 0) downloadRequest["url"] = `/api/hub-home?${encoded}`;
  }
  if (headers && Object.keys(headers).length > 0) {
    downloadRequest["headers"] = headers;
  }
  return { downloadRequest };
}
