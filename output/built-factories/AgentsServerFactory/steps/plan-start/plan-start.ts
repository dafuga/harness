type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = Object.assign(new Error(message), { code });
  throw err;
}
function isRec(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function pick(obj: Rec, keys: string[]): unknown {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}
function str(obj: Rec, keys: string[]): string {
  const v = pick(obj, keys);
  return typeof v === "string" && v.trim() !== "" ? v : "";
}
function scopeList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && x !== "");
  if (typeof v === "string" && v.trim() !== "") return v.split(/[,\s]+/).filter(Boolean);
  return [];
}
function hasScope(list: string[], wanted: string): boolean {
  return list.some((s) => s === wanted || s === "*" || s === "hub:*" || (s.endsWith(":*") && wanted.startsWith(s.slice(0, -1))));
}
export async function executePlanStart(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src: Rec = isRec(input) ? input : {};
  const validatedRaw = pick(src, ["validated-request", "validatedRequest", "validated_request"]);
  const liveRaw = pick(src, ["live-status", "liveStatus", "live_status"]);
  const computerRaw = pick(src, ["computer-status", "computerStatus", "computer_status"]);
  const validated: Rec = isRec(validatedRaw) ? validatedRaw : {};
  const live: Rec = isRec(liveRaw) ? liveRaw : {};
  const computer: Rec = isRec(computerRaw) ? computerRaw : {};
  const actor = str(validated, ["actor", "user", "principal"]);
  const account = str(validated, ["account", "account-id", "accountId"]);
  const hostIdentity: Rec = isRec(validated["host-identity"]) ? validated["host-identity"] : (isRec(validated["hostIdentity"]) ? validated["hostIdentity"] : {});
  const hostIdFromValidated = str(hostIdentity, ["id", "host-id", "hostId"]) || str(validated, ["host-id", "hostId", "machine"]);
  const checks: Rec = isRec(validated["checks"]) ? validated["checks"] : {};
  if (!isRec(validatedRaw) || (!actor && !account) || checks["identity"] === false) {
    fail("MISSING_IDENTITY", "MISSING_IDENTITY: validated-request lacks identity");
  }
  const action: Rec = isRec(validated["action"]) ? validated["action"] : {};
  const actionScope = str(action, ["scope", "required-scope"]) || str(validated, ["scope", "required-scope"]);
  const authorized = Array.from(new Set([...scopeList(validated["authorized-scope"]), ...scopeList(validated["authorizedScope"]), ...scopeList(validated["scopes"])]));
  if (checks["scope"] === false || authorized.length === 0 || (actionScope !== "" && !hasScope(authorized, actionScope)) || !hasScope(authorized, "hub:write")) {
    fail("SCOPE_UNAUTHORIZED", "SCOPE_UNAUTHORIZED: scope " + (actionScope || "hub:write") + " is not authorized for the start intent");
  }
  const liveHost: Rec = isRec(live["host-identity"]) ? live["host-identity"] : {};
  const receipt = str(validated, ["host-receipt", "receipt", "host-receipt-id", "receipt-id", "hostReceipt"]) || str(hostIdentity, ["receipt", "host-receipt", "receipt-id", "hostReceipt"]) || str(live, ["host-receipt", "receipt", "host-receipt-id", "receipt-id", "hostReceipt"]) || str(liveHost, ["receipt", "host-receipt", "receipt-id", "hostReceipt"]);
  if (!receipt) {
    fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: live-status lacks the host receipt for the start");
  }
  const stalledText = [str(live, ["status"]), str(live, ["state"]), str(live, ["run-status"]), str(live, ["run-state"]), str(validated, ["run-status"])].join(" ").toLowerCase();
  if (live["stalled"] === true || live["is-stalled"] === true || live["isStalled"] === true || stalledText.includes("stall")) {
    fail("RUN_STALLED", "RUN_STALLED: live-status shows a stalled run");
  }
  const sleepText = [str(computer, ["status"]), str(computer, ["state"]), str(computer, ["power"]), str(computer, ["sleep-state"]), str(computer, ["mode"]), str(computer, ["computer-status"]), str(computer, ["sleep"])].join(" ").toLowerCase();
  const asleep = computer["asleep"] === true || computer["sleeping"] === true || computer["is-asleep"] === true || computer["waiting-for-computer"] === true || computer["awake"] === false || computer["is-awake"] === false || sleepText.includes("sleep") || sleepText.includes("hibernat") || sleepText.includes("suspended");
  if (asleep) {
    const candidates = [str(computer, ["computer", "machine-name", "machine", "name", "hostname", "host-id", "computer-id", "id"]), str(live, ["computer", "machine-name", "machine", "name", "host-id"]), str(validated, ["computer", "machine-name", "machine", "host-id"]), hostIdFromValidated].filter(Boolean);
    const computerName = Array.from(new Set(candidates)).join(" / ") || "unknown computer";
    fail("WAITING_FOR_COMPUTER", "WAITING_FOR_COMPUTER: waiting-for-computer: " + computerName + " is asleep");
  }
  const runId = str(validated, ["run-id", "runId"]) || str(live, ["run-id", "runId"]) || str(hostIdentity, ["run-id", "runId"]);
  const correlationId = str(validated, ["correlation-id", "correlationId"]) || str(hostIdentity, ["correlation-id", "correlationId"]) || str(live, ["correlation-id", "correlationId"]);
  const hostId = hostIdFromValidated || str(live, ["host-id", "hostId", "machine"]) || str(computer, ["host-id", "id", "machine"]);
  const successComputer = str(live, ["computer"]) || str(computer, ["computer", "machine-name", "name"]) || str(live, ["machine-name", "machine"]) || hostId;
  const operations = [{ method: "POST", path: "/api/hub-home/agents" }, { method: "DELETE", path: "/api/hub-home/agents" }, { method: "POST", path: "/sync/starts/poll" }, { method: "POST", path: "/sync/starts/result" }, { method: "POST", path: "/sync/machine" }, { method: "POST", path: "/sync/permit-automatic" }].map((o) => ({ ...o, owner: "calling-handler" }));
  const intent: Rec = {
    type: "start-intent",
    intent: "start",
    service: "service.agentsserverfactory-plan-start",
    task: str(validated, ["task"]) || "plan-start",
    actor: actor,
    account: account,
    scope: "hub:write",
    "action-scope": actionScope || "hub:write",
    "authorized-scope": authorized,
    "run-id": runId,
    "correlation-id": correlationId,
    "host-id": hostId,
    "host-receipt": receipt,
    computer: successComputer,
    "machine-name": str(live, ["machine-name"]) || str(computer, ["machine-name", "name"]),
    machine: str(live, ["machine"]) || hostId,
    status: "ready",
    owner: "calling-handler",
    "io-owner": "calling-handler",
    operations: operations,
    endpoints: operations.map((o) => o.method + " " + o.path)
  };
  return { "start-intent": intent };
}
