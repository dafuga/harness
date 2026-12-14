function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadPublishedHome(
  input: Record<string, unknown>,
  deps: { home: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    fail("UNAUTHENTICATED", "Input must be an object");
  }

  const rawOwnerId: unknown = input.ownerId;
  if (typeof rawOwnerId !== "string" || rawOwnerId.trim().length === 0) {
    fail("UNAUTHENTICATED", "Missing or invalid ownerId");
  }
  const ownerId: string = rawOwnerId.trim();

  if (typeof deps !== "object" || deps === null || typeof deps.home !== "function") {
    fail("SYNC_SOURCE_FAILED", "Missing home dependency");
  }

  const snapshot: Record<string, unknown> = {
    ownerId,
    rows: [],
    version: 1,
  };

  return { snapshot };
}
