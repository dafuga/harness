function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return (() => { throw error; })() as never;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseTime(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}
function firstTime(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const parsed = parseTime(record[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}
function digArray(value: unknown, depth: number): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!isRecord(value) || depth > 4) return null;
  const arrayKeys = ["runs", "scheduledRuns", "scheduled", "overdueRuns", "items"];
  for (const key of arrayKeys) {
    if (Array.isArray(value[key])) return value[key] as unknown[];
  }
  const wrapKeys = ["data", "hubHome", "hub-home", "response", "body", "result", "snapshot"];
  for (const key of wrapKeys) {
    const nested = digArray(value[key], depth + 1);
    if (nested !== null) return nested;
  }
  return null;
}
function collectSources(value: unknown): { items: unknown[]; fromOverdue: boolean } {
  if (Array.isArray(value)) return { items: value, fromOverdue: false };
  if (!isRecord(value)) return { items: [], fromOverdue: false };
  const merged: unknown[] = [];
  let fromOverdue = false;
  let sawArray = false;
  const keys = ["runs", "scheduledRuns", "scheduled", "overdueRuns", "items"];
  for (const key of keys) {
    if (Array.isArray(value[key])) {
      sawArray = true;
      if (key === "overdueRuns") fromOverdue = true;
      for (const item of value[key] as unknown[]) merged.push(item);
    }
  }
  if (sawArray) return { items: merged, fromOverdue };
  const nested = digArray(value, 0);
  return { items: nested ?? [], fromOverdue: false };
}
export async function executeReadScheduled(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input) || !("snapshot" in input) || input["snapshot"] === undefined || input["snapshot"] === null) {
    return fail("MALFORMED_REQUEST", "snapshot is required");
  }
  let snapshot: unknown = input["snapshot"];
  if (typeof snapshot === "string") {
    const text = (snapshot as string).trim();
    if (text === "") return fail("MALFORMED_REQUEST", "snapshot must not be empty");
    try {
      snapshot = JSON.parse(text) as unknown;
    } catch {
      return fail("MALFORMED_REQUEST", "snapshot string is not valid data");
    }
  }
  if (snapshot === null || snapshot === undefined || (typeof snapshot !== "object")) {
    return fail("MALFORMED_REQUEST", "snapshot must be an object or array");
  }
  if (isRecord(snapshot) && typeof snapshot["error"] === "string" && snapshot["error"] !== "") {
    return fail("MALFORMED_REQUEST", "snapshot reports an error: " + String(snapshot["error"]));
  }
  const nowFrom: Record<string, unknown> = isRecord(snapshot) ? snapshot : {};
  const nestedNow: Record<string, unknown> = isRecord(nowFrom["snapshot"]) ? (nowFrom["snapshot"] as Record<string, unknown>) : {};
  const now = firstTime(nowFrom, ["now", "generatedAt", "retrievedAt", "timestamp", "serverTime", "currentTime"]) ?? firstTime(nestedNow, ["now", "generatedAt", "retrievedAt", "timestamp", "serverTime", "currentTime"]) ?? Date.now();
  const collected = collectSources(snapshot);
  const runs: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < collected.items.length; index += 1) {
    const raw: unknown = collected.items[index];
    const item: Record<string, unknown> = isRecord(raw) ? { ...raw } : { value: raw };
    const rawId = item["id"] ?? item["runId"] ?? item["jobId"] ?? item["name"];
    const id = typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : "run-" + String(index);
    if (seen.has(id) && (item["id"] !== undefined || item["runId"] !== undefined)) continue;
    seen.add(id);
    if (item["id"] === undefined) item["id"] = id;
    const dueMs = firstTime(item, ["dueAt", "scheduledAt", "scheduledFor", "runAt", "nextRunAt", "whenDueAt", "due_time", "time"]);
    let isOverdue = false;
    if (dueMs !== null) isOverdue = dueMs < now;
    else if (typeof item["isOverdue"] === "boolean") isOverdue = item["isOverdue"] as boolean;
    else if (collected.fromOverdue) isOverdue = true;
    else if (typeof item["whenDue"] === "string" && item["whenDue"] === "overdue") isOverdue = true;
    else if (typeof item["dueState"] === "string" && item["dueState"] === "overdue") isOverdue = true;
    const dueState = dueMs === null && !collected.fromOverdue && item["isOverdue"] === undefined && typeof item["whenDue"] !== "string" && typeof item["dueState"] !== "string" ? "unknown" : isOverdue ? "overdue" : "scheduled";
    item["dueState"] = dueState;
    item["whenDue"] = dueState;
    item["isOverdue"] = dueState === "overdue";
    if (item["status"] === undefined) item["status"] = dueState;
    runs.push(item);
  }
  return { runs };
}
