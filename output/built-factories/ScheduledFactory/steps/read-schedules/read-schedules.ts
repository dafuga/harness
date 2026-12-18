export async function executeReadSchedules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("NO_SCHEDULES", "scope is required");
  }
  const scope: unknown = (input as Record<string, unknown>).scope;
  if (
    scope === undefined ||
    scope === null ||
    scope === "" ||
    (typeof scope === "object" && !Array.isArray(scope) && Object.keys(scope as Record<string, unknown>).length === 0)
  ) {
    fail("NO_SCHEDULES", "scope is required");
  }
  if (typeof scope !== "string" && typeof scope !== "object") {
    fail("READ_FAILED", "scope must be a string or an object");
  }
  const pickList = (value: unknown): unknown => {
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const keys = ["schedules", "scheduledTasks", "scheduled-tasks", "tasks", "cronJobs", "jobs"];
      for (const key of keys) {
        if (key in record) return record[key];
      }
      if ("name" in record || "id" in record || "cron" in record || "schedule" in record) return [record];
    }
    return undefined;
  };
  let raw: unknown;
  let found = false;
  const deps: unknown =
    (input as Record<string, unknown>).deps ??
    (input as Record<string, unknown>).adapters ??
    null;
  if (deps && typeof deps === "object") {
    const bag = deps as Record<string, unknown>;
    const factory = bag.scheduledFactory as Record<string, unknown> | undefined;
    const reader: unknown =
      bag.readSchedules ?? factory?.readSchedules ?? factory?.listSchedules ?? factory?.read ?? bag.listSchedules;
    if (typeof reader === "function") {
      try {
        raw = await (reader as (value: unknown) => Promise<unknown>)(scope);
        found = true;
      } catch (caught) {
        const code = (caught as { code?: unknown } | null)?.code;
        if (code === "NO_SCHEDULES" || code === "READ_FAILED") throw caught;
        fail("READ_FAILED", "failed to read scheduled tasks");
      }
    }
  }
  if (!found) {
    const fromScope = pickList(scope);
    if (fromScope !== undefined) {
      raw = fromScope;
    } else {
      const fromInput = pickList(input);
      raw = fromInput !== undefined ? fromInput : [];
    }
    found = true;
  }
  const list = pickList(raw);
  if (list === undefined) {
    if (Array.isArray(raw)) {
      raw = [];
    } else {
      fail("READ_FAILED", "scheduled tasks could not be read");
    }
  }
  const entries: unknown[] = Array.isArray(list) ? list : (raw as unknown[]);
  if (!Array.isArray(entries)) {
    fail("READ_FAILED", "scheduled tasks could not be read");
  }
  const scheduledTasks = entries.map((entry: unknown, index: number) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      fail("READ_FAILED", "scheduled task entry is malformed");
    }
    const record = entry as Record<string, unknown>;
    const identity = record.id ?? record.name ?? record.title ?? `schedule-${index + 1}`;
    return {
      ...record,
      id: identity,
      name: record.name ?? identity,
      cron: record.cron ?? record.schedule ?? record.expression ?? null,
      nextRun: record.nextRun ?? record["next-run"] ?? record.next_run ?? record.nextRunAt ?? null,
      enabled: record.enabled ?? true,
    };
  });
  return { "scheduled-tasks": scheduledTasks };
}
