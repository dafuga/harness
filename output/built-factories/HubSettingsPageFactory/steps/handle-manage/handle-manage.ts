export async function executeHandleManage(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error("MALFORMED_REQUEST: manage is required and must be a non-empty string or a plain object") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail();
  }
  const manage: unknown = (input as Record<string, unknown>).manage;
  let query: Record<string, unknown> | undefined;
  let section: string | undefined;
  if (typeof manage === "string") {
    if (manage.trim().length === 0) {
      fail();
    }
    section = manage;
  } else if (manage !== null && typeof manage === "object" && !Array.isArray(manage)) {
    const m = manage as Record<string, unknown>;
    const rawQuery = m.query !== undefined ? m.query : m.params;
    if (rawQuery !== undefined) {
      if (rawQuery === null || typeof rawQuery !== "object" || Array.isArray(rawQuery)) {
        fail();
      }
      query = rawQuery as Record<string, unknown>;
    }
    if (m.section !== undefined) {
      if (typeof m.section !== "string" || m.section.trim().length === 0) {
        fail();
      }
      section = m.section;
    }
  } else {
    fail();
  }
  const path = "/api/hub-home";
  let url = path;
  if (query && Object.keys(query).length > 0) {
    const parts: string[] = [];
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) {
        continue;
      }
      parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value)));
    }
    if (parts.length > 0) {
      url = path + "?" + parts.join("&");
    }
  }
  const manageRequest: Record<string, unknown> = {
    method: "GET",
    path: path,
    url: url,
    endpoint: path,
  };
  if (query) {
    manageRequest.query = query;
  }
  if (section) {
    manageRequest.section = section;
  }
  return { manageRequest: manageRequest };
}
