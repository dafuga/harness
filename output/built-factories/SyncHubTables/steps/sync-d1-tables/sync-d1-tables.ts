const DECLARED_ERRORS = new Set<string>([
  "UNAUTHENTICATED",
  "CROSS_ORIGIN_FORBIDDEN",
  "SYNC_SOURCE_FAILED",
  "D1_WRITE_FAILED",
]);

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function readErrorCode(err: unknown): string | null {
  if (isPlainObject(err) && typeof err.code === "string") {
    return err.code;
  }
  if (err instanceof Error) {
    const maybeCode = (err as Error & { code?: unknown }).code;
    if (typeof maybeCode === "string") {
      return maybeCode;
    }
  }
  return null;
}

export async function executeSyncD1Tables(
  input: Record<string, unknown>,
  deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  if (!isPlainObject(input)) {
    fail("SYNC_SOURCE_FAILED", "Input must be an object");
  }
  if (deps === null || typeof deps !== "object" || typeof deps.d1 !== "function") {
    fail("D1_WRITE_FAILED", "Missing d1 dependency");
  }

  const rawOwnerId = input.ownerId;
  if (typeof rawOwnerId !== "string" || rawOwnerId.trim().length === 0) {
    fail("UNAUTHENTICATED", "Missing or invalid ownerId");
  }
  const ownerId = rawOwnerId.trim();

  const rawSnapshot = input.snapshot;
  if (!isPlainObject(rawSnapshot)) {
    fail("SYNC_SOURCE_FAILED", "Missing or invalid snapshot");
  }

  if (rawSnapshot.ownerId !== undefined) {
    if (typeof rawSnapshot.ownerId !== "string" || rawSnapshot.ownerId.trim().length === 0) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Invalid snapshot ownerId");
    }
    if (rawSnapshot.ownerId.trim() !== ownerId) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Snapshot ownerId does not match authenticated ownerId");
    }
  }

  const currentSyncedAt = parseTimestamp(rawSnapshot.synced_at ?? rawSnapshot.syncedAt);
  const previousSyncedAt = parseTimestamp(
    rawSnapshot.previous_synced_at ?? rawSnapshot.previousSyncedAt ?? rawSnapshot.lastSyncedAt
  );
  if (currentSyncedAt !== null && previousSyncedAt !== null && currentSyncedAt < previousSyncedAt) {
    fail("D1_WRITE_FAILED", "Stale synced_at timestamp violates monotonicity");
  }

  const version =
    typeof rawSnapshot.version === "number" && Number.isFinite(rawSnapshot.version)
      ? rawSnapshot.version
      : 1;
  const rowsCount = Array.isArray(rawSnapshot.rows) ? rawSnapshot.rows.length : 0;

  const taskId =
    typeof rawSnapshot.taskId === "string" && rawSnapshot.taskId.trim().length > 0
      ? rawSnapshot.taskId.trim()
      : "sync-d1-tables";
  const requestId =
    typeof rawSnapshot.requestId === "string" && rawSnapshot.requestId.trim().length > 0
      ? rawSnapshot.requestId.trim()
      : `sync-v${String(version)}`;

  let writeResponse: Record<string, unknown>;
  try {
    writeResponse = await deps.d1("write", {
      operation: "ControlTask",
      taskId,
      requestId,
      action: "sync",
    });
  } catch (err: unknown) {
    const code = readErrorCode(err);
    if (code !== null && DECLARED_ERRORS.has(code)) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "D1 write failed";
    fail("D1_WRITE_FAILED", message);
  }

  let syncResult: unknown = {
    status: "synced",
    version,
    rowCount: rowsCount,
    receipt: isPlainObject(writeResponse) ? (writeResponse.receipt ?? null) : null,
  };

  if (isPlainObject(writeResponse) && writeResponse.syncResult !== undefined) {
    syncResult = writeResponse.syncResult;
  }

  return { syncResult };
}