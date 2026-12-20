export async function executeSaveOpenedLast(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; storage: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const fail = (message: string): Error => {
    const err: Error & { code: string } = new Error(message) as Error & { code: string };
    err.code = "NO_MATCHES";
    return err;
  };
  const isEmptyItem = (value: unknown): boolean => {
    if (value === undefined || value === null) return true;
    if (typeof value === "string") return value.trim() === "";
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length === 0;
    return false;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail("input is required");
  const openedItem: unknown = input.openedItem;
  if (isEmptyItem(openedItem)) throw fail("openedItem is required");
  if (!("openedLast" in input) || input.openedLast === undefined || input.openedLast === null) throw fail("openedLast is required");
  const rawLast: unknown = input.openedLast;
  let lastList: unknown[] = [];
  if (Array.isArray(rawLast)) {
    lastList = rawLast;
  } else if (typeof rawLast === "object") {
    const rec = rawLast as Record<string, unknown>;
    const nested = rec.items ?? rec.openedLast ?? rec["opened-last"] ?? rec.value;
    if (Array.isArray(nested)) lastList = nested;
    else if (!isEmptyItem(rawLast)) lastList = [rawLast];
  } else if (typeof rawLast === "string" && rawLast.trim() !== "") {
    lastList = [rawLast];
  } else if (typeof rawLast === "number" || typeof rawLast === "boolean") {
    lastList = [rawLast];
  }
  const stableStringify = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? String(value);
    if (Array.isArray(value)) return "[" + value.map((entry) => stableStringify(entry)).join(",") + "]";
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec).sort();
    return "{" + keys.map((key) => JSON.stringify(key) + ":" + stableStringify(rec[key])).join(",") + "}";
  };
  const itemKey = (item: unknown): string => {
    if (typeof item === "string") return "id:" + item.trim();
    if (typeof item === "number" || typeof item === "boolean") return "id:" + String(item);
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const idFields = ["id", "itemId", "_id", "key", "uuid", "identifier"];
      for (const field of idFields) {
        const candidate = rec[field];
        if (candidate !== undefined && candidate !== null && String(candidate).trim() !== "") return "id:" + String(candidate);
      }
      return "obj:" + stableStringify(item);
    }
    return "obj:" + stableStringify(item);
  };
  const seen = new Set<string>();
  const result: unknown[] = [];
  const addItem = (item: unknown): void => {
    if (result.length >= 5) return;
    if (isEmptyItem(item)) return;
    const key = itemKey(item);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(item);
  };
  addItem(openedItem);
  for (const item of lastList) addItem(item);
  if (result.length === 0) throw fail("no opened item to save");
  return { "opened-last": result };
}