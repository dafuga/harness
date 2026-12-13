function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function readRequiredString(
  source: Record<string, unknown>,
  field: string
): string {
  const value = source[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("BAD_REQUEST", `Missing or invalid required field: ${field}`);
  }
  return value.trim();
}

export async function executeOpenTaskChat(
  input: Record<string, unknown>,
  deps: {
    d1: (
      action: string,
      request: Record<string, unknown>
    ) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  let receipt: unknown = undefined;

  if (typeof input !== "object" || input === null) {
    fail("BAD_REQUEST", "Input must be an object");
  }
  if (!deps || typeof deps.d1 !== "function") {
    fail("BAD_REQUEST", "d1 dependency must be provided");
  }

  const taskId = readRequiredString(input, "taskId");
  const message = readRequiredString(input, "message");
  const requestId = readRequiredString(input, "requestId");

  const result = await deps.d1("write", {
    operation: "OpenTaskChat",
    taskId,
    message,
    requestId,
  });

  if (
    typeof result !== "object" ||
    result === null ||
    !("receipt" in result) ||
    result.receipt === undefined ||
    result.receipt === null
  ) {
    fail("BAD_REQUEST", "Invalid receipt returned from OpenTaskChat");
  }

  receipt = result.receipt;
  return { receipt };
}
