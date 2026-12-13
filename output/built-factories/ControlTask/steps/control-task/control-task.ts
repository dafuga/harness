function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function readRequiredString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("INVALID_REQUEST", `Missing or invalid required input: ${key}`);
  }
  return value.trim();
}

export async function executeControlTask(
  input: Record<string, unknown>,
  deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object") {
    fail("INVALID_REQUEST", "Input must be an object.");
  }
  if (!deps || typeof deps.d1 !== "function") {
    fail("INVALID_REQUEST", "Missing required d1 adapter dependency.");
  }

  const taskId = readRequiredString(input, "taskId");
  const action = readRequiredString(input, "action");
  const requestId = readRequiredString(input, "requestId");

  let receipt: unknown = undefined;
  const response = await deps.d1("write", {
    operation: "ControlTask",
    taskId,
    action,
    requestId
  });

  if (!response || typeof response !== "object" || response.receipt === undefined || response.receipt === null) {
    fail("INVALID_REQUEST", "ControlTask adapter did not return a valid receipt.");
  }

  receipt = response.receipt;
  return { receipt };
}
