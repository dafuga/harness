function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadTaskDetail(
  input: Record<string, unknown>,
  deps: {
    d1: (
      action: string,
      request: Record<string, unknown>
    ) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be a plain object.");
  }

  const rawTaskId = input.taskId;
  if (typeof rawTaskId !== "string" || rawTaskId.trim().length === 0) {
    fail("MALFORMED_REQUEST", "taskId must be a non-empty string.");
  }
  const taskId = rawTaskId.trim();

  if (!deps || typeof deps.d1 !== "function") {
    fail("MALFORMED_REQUEST", "d1 adapter dependency is required.");
  }

  let result: Record<string, unknown>;
  try {
    result = await deps.d1("read", {
      operation: "ReadTaskDetail",
      taskId,
    });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err) {
      const code = (err as { code?: unknown }).code;
      if (code === "NOT_FOUND" || code === "MALFORMED_REQUEST") {
        throw err;
      }
    }
    const message =
      err instanceof Error ? err.message : "Task could not be retrieved.";
    fail("NOT_FOUND", message);
  }

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    fail("NOT_FOUND", "Task not found.");
  }

  const rawTask = result.task;
  if (!rawTask || typeof rawTask !== "object" || Array.isArray(rawTask)) {
    fail("NOT_FOUND", "Task not found.");
  }

  const task: Record<string, unknown> = rawTask as Record<string, unknown>;
  const latestNote: unknown =
    result.latestNote !== undefined ? result.latestNote : null;

  return {
    task,
    latestNote,
  };
}
