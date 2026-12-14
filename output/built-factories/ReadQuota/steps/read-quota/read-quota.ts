function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function executeReadQuota(
  _input: Record<string, unknown>,
  deps: {
    d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  let reply: unknown;
  try {
    reply = await deps.d1("read", { operation: "ReadQuota" });
  } catch (err: unknown) {
    if (isRecord(err) && typeof err.code === "string") {
      if (err.code === "UNAUTHENTICATED" || err.code === "D1_READ_FAILED") {
        const message =
          typeof err.message === "string" && err.message.length > 0 ? err.message : err.code;
        fail(err.code, message);
      }
    }
    const message =
      err instanceof Error && err.message.length > 0 ? err.message : "Failed to read quota from D1";
    fail("D1_READ_FAILED", message);
  }

  if (!isRecord(reply)) {
    fail("D1_READ_FAILED", "D1 read returned a non-object reply");
  }

  if (
    !Object.prototype.hasOwnProperty.call(reply, "quota") ||
    reply.quota === undefined ||
    !Object.prototype.hasOwnProperty.call(reply, "quotaUsage") ||
    reply.quotaUsage === undefined ||
    !Object.prototype.hasOwnProperty.call(reply, "syncedAt") ||
    reply.syncedAt === undefined
  ) {
    fail("D1_READ_FAILED", "D1 read reply is missing required quota fields");
  }

  return reply;
}
