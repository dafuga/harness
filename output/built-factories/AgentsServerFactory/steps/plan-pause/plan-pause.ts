function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const text = asString(item);
    if (text !== null) result.push(text);
  }
  return result;
}
export async function executePlanPause(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const source = asRecord(input) ?? {};
  const validatedRequest =
    asRecord(source["validated-request"]) ??
    asRecord(source["validatedRequest"]) ??
    (asString(source["actor"]) !== null || asString(source["account"]) !== null ? source : null);
  if (validatedRequest === null) fail("MISSING_IDENTITY", "validated-request is required");
  const identityRecord = asRecord(validatedRequest["identity"]) ?? {};
  const actor =
    asString(validatedRequest["actor"]) ??
    asString(validatedRequest["identity"]) ??
    asString(identityRecord["actor"]) ??
    asString(identityRecord["id"]);
  const account =
    asString(validatedRequest["account"]) ??
    asString(validatedRequest["account-id"]) ??
    asString(validatedRequest["accountId"]) ??
    asString(identityRecord["account"]);
  if (actor === null || account === null) fail("MISSING_IDENTITY", "actor and account are required");
  const checks = asRecord(validatedRequest["checks"]) ?? {};
  if (validatedRequest["validated"] === false) fail("MISSING_IDENTITY", "request is not validated");
  if ("identity" in checks && checks["identity"] !== true) fail("MISSING_IDENTITY", "identity check failed");
  const authorizedScope = asStringArray(validatedRequest["authorized-scope"] ?? validatedRequest["authorizedScope"] ?? validatedRequest["scopes"]);
  const action = asRecord(validatedRequest["action"]) ?? {};
  const actionScope = asString(action["scope"]) ?? asString(validatedRequest["scope"]) ?? asString(validatedRequest["required-scope"]);
  if ("scope" in checks && checks["scope"] !== true) fail("SCOPE_UNAUTHORIZED", "scope check failed");
  if (actionScope !== null && authorizedScope.length > 0 && !authorizedScope.includes(actionScope)) fail("SCOPE_UNAUTHORIZED", "action scope is not authorized");
  const scope = actionScope ?? (authorizedScope.includes("hub:write") ? "hub:write" : authorizedScope[0] ?? null);
  if (scope === null) fail("SCOPE_UNAUTHORIZED", "an authorized scope is required");
  const hostIdentity = asRecord(validatedRequest["host-identity"]) ?? asRecord(validatedRequest["hostIdentity"]) ?? asRecord(validatedRequest["host"]) ?? {};
  const receipt = asString(hostIdentity["receipt"]) ?? asString(validatedRequest["host-receipt"]) ?? asString(validatedRequest["receipt"]);
  if (receipt === null) fail("HOST_RECEIPT_MISSING", "host receipt is required");
  const hostId = asString(hostIdentity["id"]) ?? asString(hostIdentity["host-id"]) ?? asString(hostIdentity["machine-id"]) ?? asString(validatedRequest["host-id"]) ?? asString(validatedRequest["machine-id"]) ?? asString(validatedRequest["host"]);
  if ("correlation" in checks && checks["correlation"] !== true) fail("MISSING_IDENTITY", "correlation check failed");
  const correlationId = asString(validatedRequest["correlation-id"]) ?? asString(validatedRequest["correlationId"]) ?? asString(hostIdentity["correlation-id"]) ?? asString(hostIdentity["correlationId"]);
  if (correlationId === null) fail("MISSING_IDENTITY", "correlation-id is required");
  const task = asString(validatedRequest["task"]) ?? asString(validatedRequest["task-id"]) ?? asString(validatedRequest["taskId"]);
  if (task === null) fail("MISSING_IDENTITY", "task is required");
  const claimedRunId = asString(validatedRequest["run-id"]) ?? asString(validatedRequest["runId"]) ?? asString(hostIdentity["run-id"]) ?? asString(hostIdentity["runId"]);
  const run = asRecord(source["run"]) ?? asRecord(source["runRecord"]) ?? asRecord(validatedRequest["run"]);
  if (run === null) fail("WAITING_FOR_COMPUTER", "run is required");
  if (run["stalled"] === true) fail("RUN_STALLED", "run is stalled");
  const status = asString(run["status"]) ?? asString(run["state"]);
  if (status !== "running") fail("WAITING_FOR_COMPUTER", "run is not running");
  const machineId = asString(run["machine-id"]) ?? asString(run["machineId"]) ?? asString(run["machine"]) ?? asString(run["host-id"]) ?? hostId;
  if (hostId === null || machineId === null) fail("WAITING_FOR_COMPUTER", "host machine is required");
  if (hostId !== machineId) fail("WAITING_FOR_COMPUTER", "run host does not match host identity");
  if (hostIdentity["confirmed"] === false) fail("WAITING_FOR_COMPUTER", "host is not confirmed");
  if ("host" in checks && checks["host"] !== true) fail("WAITING_FOR_COMPUTER", "host check failed");
  const runRecordId = asString(run["run-id"]) ?? asString(run["id"]) ?? asString(run["runId"]);
  const runId = claimedRunId ?? runRecordId;
  if (runId === null) fail("WAITING_FOR_COMPUTER", "run-id is required");
  if (claimedRunId !== null && runRecordId !== null && claimedRunId !== runRecordId) fail("WAITING_FOR_COMPUTER", "run-id does not match run");
  const endpoint = `/api/runs/${encodeURIComponent(runId)}/pause`;
  const pauseIntent = {
    type: "pause",
    intent: "pause",
    method: "POST",
    endpoint,
    path: endpoint,
    url: endpoint,
    "run-id": runId,
    "correlation-id": correlationId,
    account,
    actor,
    task,
    scope,
    "authorized-scope": authorizedScope,
    "host-id": hostId,
    "machine-id": machineId,
    host: hostId,
    machine: machineId,
    resource: "run",
    source: "PlanPause"
  };
  return { "pause-intent": pauseIntent };
}
