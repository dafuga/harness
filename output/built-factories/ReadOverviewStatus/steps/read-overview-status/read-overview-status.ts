type ReadOverviewStatusDeps = {
  d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const DECLARED_ERRORS = new Set<string>([
  "UNAUTHENTICATED",
  "NOT_SYNCED",
  "D1_READ_FAILED",
]);

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function executeReadOverviewStatus(
  input: Record<string, unknown>,
  deps: ReadOverviewStatusDeps
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("D1_READ_FAILED", "Input must be an object");
  }
  if (!isRecord(deps) || typeof deps.d1 !== "function") {
    fail("D1_READ_FAILED", "Missing d1 dependency");
  }

  let reply: unknown;
  try {
    reply = await deps.d1("read", { operation: "ReadOverviewStatus" });
  } catch (err: unknown) {
    if (isRecord(err) && typeof err.code === "string" && DECLARED_ERRORS.has(err.code)) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Failed to read overview status";
    fail("D1_READ_FAILED", message);
  }

  if (
    !isRecord(reply) ||
    !Object.prototype.hasOwnProperty.call(reply, "overview") ||
    reply.overview === undefined
  ) {
    fail("D1_READ_FAILED", "D1 read reply missing overview");
  }

  const keys = Object.keys(reply);
  if (keys.length !== 1 || keys[0] !== "overview") {
    fail("D1_READ_FAILED", "D1 read reply must have exact keys [overview]");
  }

  return reply;
}
