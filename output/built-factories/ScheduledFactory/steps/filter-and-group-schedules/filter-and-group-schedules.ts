function makeError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asLowerString(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const ALL_TOKENS = new Set(["", "all", "*", "any", "everything", "both", "none"]);
const ACTIVE_TOKENS = new Set(["active", "enabled", "running", "live", "on"]);
const PAUSED_TOKENS = new Set(["paused", "disabled", "inactive", "suspended", "off", "stopped"]);

function classifyRow(row: Record<string, unknown>): "active" | "paused" {
  const status = asLowerString(row.status ?? row.state);
  if (PAUSED_TOKENS.has(status)) return "paused";
  if (ACTIVE_TOKENS.has(status)) return "active";
  if (row.enabled === false) return "paused";
  if (row.enabled === true) return "active";
  if (row.active === false) return "paused";
  if (row.paused === true) return "paused";
  return "active";
}

function rowText(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  return value === undefined || value === null ? "" : String(value).trim().toLowerCase();
}

function hasKey(rows: Record<string, unknown>[], key: string): boolean {
  return rows.some((row) => Object.prototype.hasOwnProperty.call(row, key));
}

function filterByToken(rows: Record<string, unknown>[], rawToken: string): Record<string, unknown>[] {
  const token = rawToken.trim().toLowerCase();
  if (ALL_TOKENS.has(token)) return rows;
  if (ACTIVE_TOKENS.has(token)) return rows.filter((row) => classifyRow(row) === "active");
  if (PAUSED_TOKENS.has(token)) return rows.filter((row) => classifyRow(row) === "paused");
  const separator = token.includes("=") ? "=" : token.includes(":") ? ":" : "";
  if (separator) {
    const splitAt = token.indexOf(separator);
    const key = token.slice(0, splitAt).trim();
    const value = token.slice(splitAt + 1).trim();
    if (key && value && hasKey(rows, key)) {
      return rows.filter((row) => rowText(row, key) === value);
    }
    return rows;
  }
  const byIdOrName = rows.filter((row) => rowText(row, "id") === token || rowText(row, "name") === token);
  if (byIdOrName.length > 0) return byIdOrName;
  const bySubstring = rows.filter((row) => rowText(row, "id").includes(token) || rowText(row, "name").includes(token));
  if (bySubstring.length > 0) return bySubstring;
  return rows;
}

function applyScope(rows: Record<string, unknown>[], scope: unknown): Record<string, unknown>[] {
  if (scope === undefined || scope === null) {
    throw makeError("READ_FAILED", "Missing required input: scope");
  }
  if (typeof scope === "string") return filterByToken(rows, scope);
  if (typeof scope === "boolean") return scope ? rows.filter((row) => classifyRow(row) === "active") : rows;
  if (typeof scope === "number") return rows;
  if (Array.isArray(scope)) {
    if (scope.length === 0) return rows;
    const tokens = scope.map((item) => String(item).trim().toLowerCase()).filter((item) => item.length > 0);
    if (tokens.length === 0) return rows;
    return rows.filter((row) => {
      const id = rowText(row, "id");
      const name = rowText(row, "name");
      const status = asLowerString(row.status ?? row.state);
      const group = classifyRow(row);
      return tokens.some((token) => token === id || token === name || token === status || token === group || (ALL_TOKENS.has(token) && token !== ""));
    });
  }
  if (isRecord(scope)) {
    let result = rows;
    const statusKeys = ["status", "group", "type", "mode", "filter", "scope", "category", "state"];
    for (const key of statusKeys) {
      const value = scope[key];
      if (typeof value === "string") result = filterByToken(result, value);
    }
    if (typeof scope.enabled === "boolean") {
      result = result.filter((row) => row.enabled === scope.enabled);
    }
    if (typeof scope.active === "boolean") {
      result = result.filter((row) => (classifyRow(row) === "active") === scope.active);
    }
    if (typeof scope.paused === "boolean") {
      result = result.filter((row) => (classifyRow(row) === "paused") === scope.paused);
    }
    const idValue = scope.id ?? scope.ids;
    if (typeof idValue === "string" && idValue.trim() !== "") {
      result = filterByToken(result, idValue);
    } else if (Array.isArray(idValue) && idValue.length > 0) {
      result = applyScope(result, idValue);
    }
    if (typeof scope.name === "string" && scope.name.trim() !== "") {
      result = filterByToken(result, scope.name);
    }
    for (const key of Object.keys(scope)) {
      if (statusKeys.includes(key) || ["enabled", "active", "paused", "id", "ids", "name"].includes(key)) continue;
      const value = scope[key];
      if ((typeof value === "string" || typeof value === "number" || typeof value === "boolean") && hasKey(result, key)) {
        result = result.filter((row) => String(row[key]).trim().toLowerCase() === String(value).trim().toLowerCase());
      }
    }
    return result;
  }
  return rows;
}

export async function executeFilterAndGroupSchedules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError("READ_FAILED", "Missing required input: schedule-rows");
  }
  if (!Object.prototype.hasOwnProperty.call(input, "schedule-rows") || input["schedule-rows"] === undefined || input["schedule-rows"] === null) {
    throw makeError("READ_FAILED", "Missing required input: schedule-rows");
  }
  if (!Object.prototype.hasOwnProperty.call(input, "scope") || input.scope === undefined || input.scope === null) {
    throw makeError("READ_FAILED", "Missing required input: scope");
  }
  const rawRows = input["schedule-rows"];
  if (!Array.isArray(rawRows)) {
    throw makeError("READ_FAILED", "Input schedule-rows must be an array");
  }
  if (rawRows.length === 0) {
    throw makeError("NO_SCHEDULES", "No schedules provided");
  }
  const rows: Record<string, unknown>[] = [];
  for (const rawRow of rawRows) {
    if (!isRecord(rawRow)) {
      throw makeError("READ_FAILED", "Each schedule row must be an object");
    }
    rows.push({ ...rawRow });
  }
  const filtered = applyScope(rows, input.scope);
  if (filtered.length === 0) {
    throw makeError("NO_SCHEDULES", "No schedules match the requested scope");
  }
  const active = filtered.filter((row) => classifyRow(row) === "active");
  const paused = filtered.filter((row) => classifyRow(row) === "paused");
  const grouped: Record<string, unknown> = {
    active,
    paused,
    all: filtered,
    filtered,
    groups: [
      { key: "active", label: "Active", schedules: active, count: active.length },
      { key: "paused", label: "Paused", schedules: paused, count: paused.length },
    ],
    counts: { total: filtered.length, active: active.length, paused: paused.length },
    total: filtered.length,
    activeCount: active.length,
    pausedCount: paused.length,
    scope: input.scope,
  };
  return { "grouped-schedules": grouped };
}
