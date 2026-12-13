export async function executeLoadBlocked1(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = { method: "GET", path: "/api/tracker-overview" } as const;
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", `LoadBlocked1 requires an object input for ${request.method} ${request.path}`);
  }
  let source: unknown = (input as Record<string, unknown>).trackerOverview;
  if (source === undefined || source === null) {
    fail("MISSING_AUTHORIZED_DATA", `Missing trackerOverview authorized data for ${request.method} ${request.path}`);
  }
  if (typeof source === "string") {
    try {
      source = JSON.parse(source) as unknown;
    } catch {
      fail("MALFORMED_REQUEST", "trackerOverview string is not valid JSON");
    }
  }
  if (!source || typeof source !== "object") {
    fail("MALFORMED_REQUEST", "trackerOverview must be an object");
  }
  if ((source as Record<string, unknown>).authorized === false) {
    fail("MISSING_AUTHORIZED_DATA", "trackerOverview is not authorized");
  }
  const normalize = (key: unknown): string =>
    typeof key === "string" ? key.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const isBlocked1 = (key: unknown): boolean => normalize(key) === "blocked1";
  const seen = new Set<unknown>();
  const queue: unknown[] = [source];
  let found = false;
  let value: unknown;
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      for (const entry of current) {
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          const record = entry as Record<string, unknown>;
          const label = record.title ?? record.label ?? record.name ?? record.id ?? record.key;
          if (isBlocked1(label)) {
            found = true;
            value = record.data ?? record.value ?? record.content ?? entry;
            break;
          }
        }
        queue.push(entry);
      }
      if (found) break;
    } else {
      const record = current as Record<string, unknown>;
      let hit = false;
      for (const [key, entryValue] of Object.entries(record)) {
        if (isBlocked1(key)) {
          found = true;
          value = entryValue;
          hit = true;
          break;
        }
      }
      if (hit) break;
      for (const entryValue of Object.values(record)) queue.push(entryValue);
    }
  }
  if (!found && source && typeof source === "object" && !Array.isArray(source)) {
    const blocked = (source as Record<string, unknown>).blocked;
    if (Array.isArray(blocked) && blocked.length > 0) {
      found = true;
      value = blocked[0];
    }
  }
  if (!found) {
    fail("MISSING_AUTHORIZED_DATA", "trackerOverview does not contain Blocked 1 data");
  }
  return { blocked1: value };
}
