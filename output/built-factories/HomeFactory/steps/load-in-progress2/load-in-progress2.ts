function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalize(value: unknown): string {
  if (typeof value !== "string") return "";
  const spaced = value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function isInProgress2(value: unknown): boolean {
  const n = normalize(value);
  return n === "in progress 2" || n === "inprogress2" || n === "in progress2";
}
function sectionItems(entry: Record<string, unknown>): unknown {
  const keys = ["items", "tasks", "entries", "cards", "rows", "records"];
  for (const key of keys) {
    if (Array.isArray(entry[key])) return entry[key];
  }
  return entry;
}
function findInSectionList(list: unknown[]): unknown | undefined {
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const label = entry.title ?? entry.name ?? entry.label ?? entry.id ?? entry.key ?? entry.status ?? entry.column;
    if (isInProgress2(label)) return sectionItems(entry);
  }
  return undefined;
}
function filterItems(list: unknown[]): unknown[] | undefined {
  const matched = list.filter((item) => {
    if (!isRecord(item)) return false;
    const fields = [item.status, item.statusLabel, item.column, item.section, item.category, item.lane, item.group, item.state];
    return fields.some((f) => isInProgress2(f));
  });
  return matched.length > 0 ? matched : undefined;
}
function search(node: unknown, depth: number): unknown | undefined {
  if (depth > 5 || node === null || node === undefined) return undefined;
  if (Array.isArray(node)) {
    const fromSection = findInSectionList(node);
    if (fromSection !== undefined) return fromSection;
    const filtered = filterItems(node);
    if (filtered !== undefined) return filtered;
    if (node.length > 0 && node.every((x) => isRecord(x))) return undefined;
    for (const item of node) {
      const found = search(item, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(node)) return undefined;
  const directKeys = ["inProgress2", "In progress 2", "in_progress_2", "in-progress-2"];
  for (const key of directKeys) {
    if (key in node && node[key] !== undefined && node[key] !== null) return node[key];
  }
  const sectionKeys = ["sections", "columns", "groups", "categories", "lanes", "boards"];
  for (const key of sectionKeys) {
    if (Array.isArray(node[key])) {
      const found = findInSectionList(node[key] as unknown[]);
      if (found !== undefined) return found;
    }
  }
  const itemKeys = ["items", "tasks", "entries", "cards", "rows"];
  for (const key of itemKeys) {
    if (Array.isArray(node[key])) {
      const filtered = filterItems(node[key] as unknown[]);
      if (filtered !== undefined) return filtered;
    }
  }
  const nestedKeys = ["data", "overview", "result", "response", "trackerOverview"];
  for (const key of nestedKeys) {
    if (key in node) {
      const found = search(node[key], depth + 1);
      if (found !== undefined) return found;
    }
  }
  for (const key of Object.keys(node)) {
    if (sectionKeys.includes(key) || itemKeys.includes(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) {
      const found = findInSectionList(value);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}
export async function executeLoadInProgress2(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError("MALFORMED_REQUEST", "Input must be an object containing trackerOverview from GET /api/tracker-overview.");
  }
  const trackerOverview: unknown = input.trackerOverview;
  if (trackerOverview === undefined || trackerOverview === null) {
    throw makeError("MISSING_AUTHORIZED_DATA", "trackerOverview is required from authorized GET /api/tracker-overview response data.");
  }
  if (typeof trackerOverview !== "object") {
    throw makeError("MALFORMED_REQUEST", "trackerOverview must be an object or array from GET /api/tracker-overview.");
  }
  if (isRecord(trackerOverview) && trackerOverview.authorized === false) {
    throw makeError("MISSING_AUTHORIZED_DATA", "trackerOverview is not authorized data from GET /api/tracker-overview.");
  }
  const inProgress2 = search(trackerOverview, 0);
  if (inProgress2 === undefined) {
    throw makeError("MISSING_AUTHORIZED_DATA", "No In progress 2 section was found in trackerOverview from GET /api/tracker-overview.");
  }
  return { inProgress2 };
}
