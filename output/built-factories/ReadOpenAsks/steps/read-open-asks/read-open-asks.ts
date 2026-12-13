function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function timestampOf(ask: Record<string, unknown>): number | null {
  const keys = ["createdAt", "created_at", "created", "timestamp", "date", "time", "updatedAt", "updated_at"];
  for (const key of keys) {
    const value: unknown = ask[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

export async function executeReadOpenAsks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    return fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  const snapshot: unknown = input.snapshot;
  if (!isRecord(snapshot)) {
    return fail("MALFORMED_REQUEST", "Input snapshot is required and must be an object.");
  }
  const openAsks: unknown = snapshot.openAsks;
  if (!Array.isArray(openAsks)) {
    return fail("MALFORMED_REQUEST", "Input snapshot.openAsks is required and must be an array.");
  }
  const asks: Record<string, unknown>[] = [];
  for (const item of openAsks as unknown[]) {
    if (!isRecord(item)) {
      return fail("MALFORMED_REQUEST", "Each open ask must be an object.");
    }
    asks.push(item);
  }
  const sortedAsks: Record<string, unknown>[] = [...asks].sort((a, b) => {
    const aTime = timestampOf(a);
    const bTime = timestampOf(b);
    if (aTime === null || bTime === null) {
      return 0;
    }
    return aTime - bTime;
  });
  const result: Record<string, unknown> = { asks: sortedAsks };
  return result;
}
