function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadTasks(
  input: Record<string, unknown>,
  deps: {
    d1: (
      action: string,
      request: Record<string, unknown>
    ) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  let tasks: unknown[] = [];
  let nextCursor: string | null = null;

  if (!input || typeof input !== "object") {
    fail("BAD_REQUEST", "input must be an object");
  }
  if (!deps || typeof deps.d1 !== "function") {
    fail("BAD_REQUEST", "deps.d1 must be a function");
  }

  const request: Record<string, unknown> = {
    operation: "ReadTasks",
  };

  if (input.cursor !== undefined && input.cursor !== null) {
    if (typeof input.cursor !== "string" || input.cursor.trim().length === 0) {
      fail("BAD_REQUEST", "cursor must be a non-empty string");
    }
    request.cursor = input.cursor;
  }

  if (input.limit !== undefined && input.limit !== null) {
    if (
      typeof input.limit !== "number" ||
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 100
    ) {
      fail("BAD_REQUEST", "limit must be an integer between 1 and 100");
    }
    request.limit = input.limit;
  }

  if (input.status !== undefined && input.status !== null) {
    if (typeof input.status !== "string" || input.status.trim().length === 0) {
      fail("BAD_REQUEST", "status must be a non-empty string");
    }
    request.status = input.status;
  }

  const result = await deps.d1("read", request);
  if (!result || typeof result !== "object") {
    fail("BAD_REQUEST", "d1:read returned an invalid response");
  }

  if (!Array.isArray(result.tasks)) {
    fail("BAD_REQUEST", "d1:read response missing tasks array");
  }
  tasks = result.tasks;

  if (result.nextCursor === undefined || result.nextCursor === null) {
    nextCursor = null;
  } else if (typeof result.nextCursor === "string") {
    nextCursor = result.nextCursor;
  } else {
    fail("BAD_REQUEST", "d1:read response has invalid nextCursor");
  }

  return { tasks, nextCursor };
}
