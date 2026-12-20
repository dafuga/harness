type AnyRecord = Record<string, any>;
const TIMESTAMP_KEYS = ["nextOccurrenceAt", "nextOccurrence", "occurrenceAt", "dueAt", "scheduledAt", "scheduleAt", "nextRunAt", "nextRun", "runAt", "startsAt", "startAt", "at", "datetime", "dateTime", "date", "time", "timestamp", "when"];
function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function pick(record: AnyRecord, keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}
function toDate(value: unknown): Date | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" || typeof value === "string") {
    if (typeof value === "string" && value.trim() === "") return null;
    const date = new Date(value as any);
    return isNaN(date.getTime()) ? null : date;
  }
  if (isRecord(value)) {
    const nested = pick(value, ["iso", "iso8601", "at", "timestamp", "value", "dateTime", "datetime", "date"]);
    return nested === undefined ? null : toDate(nested);
  }
  return null;
}
function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
function calendarDateInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string): string => {
    const found = parts.find((item) => item.type === type);
    return found ? found.value : "";
  };
  return part("year") + "-" + part("month") + "-" + part("day");
}
function statusOf(record: AnyRecord): string {
  const status = pick(record, ["status", "state"]);
  return typeof status === "string" ? status.trim().toLowerCase() : "";
}
function collectionValues(value: unknown, label: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) {
    if (pick(value, ["id", ...TIMESTAMP_KEYS]) !== undefined) return [value];
    return Object.entries(value).map(([key, entry]) => isRecord(entry) ? { ...entry, id: entry["id"] ?? key } : { id: key, value: entry });
  }
  return fail("MISSING_SELECTED_ACTION", label + " must be a list");
}
function receiptValues(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) {
    if (pick(value, ["id", "status", "state", "actionId", "selectedAction", "sourceId"]) !== undefined) return [value];
    const nested = Object.values(value).filter((entry) => Array.isArray(entry));
    if (nested.length > 0) {
      const flattened: unknown[] = [];
      for (const entry of nested) flattened.push(...(entry as unknown[]));
      return flattened;
    }
    return Object.entries(value).map(([key, entry]) => isRecord(entry) ? { ...entry, id: entry["id"] ?? key } : { id: key, value: entry });
  }
  return [value];
}
function validateReceipts(values: unknown[]): void {
  const seen = new Set<string>();
  for (const raw of values) {
    const record: AnyRecord = isRecord(raw) ? raw : { id: typeof raw === "string" ? raw : undefined, value: raw };
    const status = statusOf(record);
    if (record["stale"] === true || status === "stale" || status === "stale-occurrence") fail("STALE_OCCURRENCE", "An input receipt refers to a stale occurrence");
    if (record["alreadyHandled"] === true || record["handled"] === true || status === "already-handled" || status === "already_handled") fail("ALREADY_HANDLED", "An input receipt refers to an already handled occurrence");
    const selected = record["selectedAction"];
    let actionId = pick(record, ["actionId", "action-id", "selectedActionId", "selectedActionID"]);
    if (actionId === undefined && typeof selected === "string") actionId = selected;
    if (actionId === undefined && isRecord(selected)) actionId = pick(selected, ["id", "actionId", "action-id"]);
    if (actionId !== undefined) {
      const key = String(actionId);
      if (seen.has(key)) fail("DUPLICATE_ACTION", "Duplicate action in input receipts: " + key);
      seen.add(key);
    } else if (record["needsAction"] === true || record["needsSelectedAction"] === true) {
      fail("MISSING_SELECTED_ACTION", "An input receipt is missing its selected action");
    }
  }
}
function normalizeEntry(raw: unknown, kind: string, index: number, projectTimeZone: string): { item: AnyRecord; timeMs: number } {
  let base: AnyRecord;
  if (isRecord(raw)) base = { ...raw };
  else if (typeof raw === "string") base = { raw };
  else base = { value: raw };
  const status = statusOf(base);
  if (base["stale"] === true || status === "stale" || status === "stale-occurrence") fail("STALE_OCCURRENCE", "A " + kind + " refers to a stale occurrence");
  const idValue = pick(base, ["id", "reminderId", "jobId", "repeatingJobId", "scheduleId", "occurrenceId", "sourceId"]);
  const id: unknown = idValue === undefined ? kind + "-" + String(index + 1) : idValue;
  const stamp = pick(base, TIMESTAMP_KEYS);
  const occurrence = stamp === undefined ? null : toDate(stamp);
  const entryTimeZone = pick(base, ["time-zone", "timeZone", "timezone", "tz", "zone"]);
  const effectiveTimeZone = typeof entryTimeZone === "string" && entryTimeZone.trim() !== "" && isValidTimeZone(entryTimeZone.trim()) ? entryTimeZone.trim() : projectTimeZone;
  const calendarDate = occurrence ? calendarDateInTimeZone(occurrence, effectiveTimeZone) : null;
  const recurrence = pick(base, ["recurrence", "repeat", "recurrenceRule", "recurring", "rrule"]);
  const item: AnyRecord = {
    ...base,
    kind,
    sourceKind: kind,
    id,
    sourceId: id,
    key: kind + ":" + String(id),
    occurrenceAt: occurrence ? occurrence.toISOString() : null,
    calendarDate,
    timeZone: effectiveTimeZone,
    recurrence: recurrence === undefined ? null : recurrence,
  };
  if (item["type"] === undefined) item["type"] = kind;
  return { item, timeMs: occurrence ? occurrence.getTime() : Number.POSITIVE_INFINITY };
}
export async function executeProjectSchedules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("MISSING_TIME_ZONE", "time-zone is missing");
  const timeZoneValue = input["time-zone"] ?? input["timeZone"] ?? input["timezone"];
  if (typeof timeZoneValue !== "string" || timeZoneValue.trim() === "" || !isValidTimeZone(timeZoneValue.trim())) {
    fail("MISSING_TIME_ZONE", "time-zone is missing or is not a valid IANA time zone");
  }
  const timeZone = (timeZoneValue as string).trim();
  const nowValue = input["now"];
  if (nowValue === undefined || nowValue === null || nowValue === "") fail("STALE_OCCURRENCE", "now is missing");
  const nowDate = toDate(nowValue);
  if (!nowDate) fail("STALE_OCCURRENCE", "now must be a valid date-time");
  const remindersValue = input["reminders"];
  if (remindersValue === undefined || remindersValue === null) fail("MISSING_SELECTED_ACTION", "reminders is missing");
  const jobsValue = input["repeating-jobs"] ?? input["repeatingJobs"];
  if (jobsValue === undefined || jobsValue === null) fail("MISSING_SELECTED_ACTION", "repeating-jobs is missing");
  const receiptsValue = input["input-receipts"] ?? input["inputReceipts"];
  if (receiptsValue === undefined || receiptsValue === null) fail("MISSING_SELECTED_ACTION", "input-receipts is missing");
  validateReceipts(receiptValues(receiptsValue));
  const reminders = collectionValues(remindersValue, "reminders");
  const jobs = collectionValues(jobsValue, "repeating-jobs");
  const entries: { item: AnyRecord; timeMs: number }[] = [];
  reminders.forEach((entry, index) => entries.push(normalizeEntry(entry, "reminder", index, timeZone)));
  jobs.forEach((entry, index) => entries.push(normalizeEntry(entry, "repeating-job", index, timeZone)));
  const keyCounts = new Map<string, number>();
  for (const entry of entries) {
    const key = String(entry.item["key"]);
    const count = (keyCounts.get(key) ?? 0) + 1;
    keyCounts.set(key, count);
    if (count > 1) entry.item["key"] = key + "#" + String(count);
  }
  entries.sort((a, b) => {
    if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
    const kindOrder = String(a.item["kind"]).localeCompare(String(b.item["kind"]));
    if (kindOrder !== 0) return kindOrder;
    return String(a.item["id"]).localeCompare(String(b.item["id"]));
  });
  const todayDate = calendarDateInTimeZone(nowDate, timeZone);
  const today: AnyRecord[] = [];
  const later: AnyRecord[] = [];
  const byDate = new Map<string, AnyRecord[]>();
  for (const entry of entries) {
    const item = entry.item;
    const dateValue = item["calendarDate"];
    const dateText = typeof dateValue === "string" ? dateValue : null;
    if (dateText !== null && dateText <= todayDate) today.push(item);
    else later.push(item);
    if (dateText !== null) {
      const list = byDate.get(dateText) ?? [];
      list.push(item);
      byDate.set(dateText, list);
    }
  }
  const calendarDays = Array.from(byDate.keys()).sort().map((date) => ({ date, items: byDate.get(date) ?? [] }));
  return {
    "today-and-later-groups": { today, later },
    "calendar-days": calendarDays,
  };
}
