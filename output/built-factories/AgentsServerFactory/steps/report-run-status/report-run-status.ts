function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function asRecord(v: unknown): Record<string, unknown> | undefined {
  if (isRecord(v)) return v;
  if (typeof v === "string" && v.trim().startsWith("{")) {
    try {
      const p: unknown = JSON.parse(v);
      if (isRecord(p)) return p;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
function fail(code: string, message: string, extra?: Record<string, unknown>): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  if (extra) Object.assign(err, extra);
  throw err;
}
function getField(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (k in obj) return obj[k];
  }
  return undefined;
}
function text(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (isRecord(v)) return text(getField(v, ["host-receipt", "receipt-id", "hostReceipt", "receiptId", "id", "code", "value", "name"]));
  return "";
}
function norm(v: unknown): string {
  return text(v).toLowerCase().replace(/_/g, "-").replace(/ /g, "-");
}
function collectText(sources: Record<string, unknown>[], keys: string[]): string[] {
  const out: string[] = [];
  for (const s of sources) {
    for (const k of keys) {
      const t = text(getField(s, [k]));
      if (t && !out.includes(t)) out.push(t);
    }
  }
  return out;
}
function secretKey(k: string): boolean {
  const l = k.toLowerCase();
  const bad = ["secret", "password", "passwd", "credential", "api-key", "apikey", "api_key", "private-key", "privatekey", "access-key", "signing-key", "seed-phrase", "mnemonic", "token", "authorization", "cookie"];
  for (const b of bad) {
    if (l.includes(b)) return true;
  }
  return false;
}
function sanitize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => sanitize(x));
  if (isRecord(v)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v)) {
      if (!secretKey(k)) out[k] = sanitize(v[k]);
    }
    return out;
  }
  return v;
}
export async function executeReportRunStatus(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) return fail("MISSING_IDENTITY", "MISSING_IDENTITY: run and live-status are required");
  const run = asRecord(input["run"]);
  const live = asRecord(input["live-status"] !== undefined ? input["live-status"] : input["liveStatus"]);
  if (!run || !live) return fail("MISSING_IDENTITY", "MISSING_IDENTITY: run and live-status are required");
  const runIdKeys = ["run-id", "runId", "run_id"];
  const corrKeys = ["correlation-id", "correlationId", "correlation_id"];
  const accountKeys = ["account", "account-id", "accountId"];
  const taskKeys = ["task", "task-id", "taskId", "task-name"];
  const hostKeys = ["host-id", "hostId", "computer-id", "computerId"];
  const runRunId = text(getField(run, runIdKeys));
  const liveRunId = text(getField(live, runIdKeys));
  const runCorr = text(getField(run, corrKeys));
  const liveCorr = text(getField(live, corrKeys));
  const runAccount = text(getField(run, accountKeys));
  const liveAccount = text(getField(live, accountKeys));
  const runTask = text(getField(run, taskKeys));
  const liveTask = text(getField(live, taskKeys));
  const runHost = text(getField(run, hostKeys));
  const liveHost = text(getField(live, hostKeys));
  if (!runRunId || !liveRunId || !runCorr || !liveCorr || !runAccount || !liveAccount) {
    return fail("MISSING_IDENTITY", "MISSING_IDENTITY: run-id, correlation-id and account are required in run and live-status");
  }
  const statusKeys = ["status", "state", "run-status", "live-status", "runStatus", "liveStatus", "phase", "current-state"];
  const statuses: string[] = [];
  for (const src of [run, live]) {
    for (const k of statusKeys) {
      const s = norm(getField(src, [k]));
      if (s) statuses.push(s);
    }
  }
  const waitingKeys = ["waiting-for-computer", "waitingForComputer", "awaiting-computer", "awaitingComputer", "awaited-computer", "awaitedComputer", "waiting-for-host"];
  let waitingFlag = false;
  for (const src of [run, live]) {
    for (const k of waitingKeys) {
      const raw = getField(src, [k]);
      if (raw === true || (typeof raw === "string" && raw.trim() !== "")) waitingFlag = true;
    }
  }
  const waitingStatus = statuses.some((s) => s === "waiting" || s.includes("waiting-for-computer") || s.includes("waiting-for-host") || (s.includes("waiting") && (s.includes("computer") || s.includes("host"))));
  if (waitingFlag || waitingStatus) {
    const names = collectText([run, live], ["awaited-computer", "awaiting-computer", "waiting-for-computer", "waitingForComputer", "awaited-host-id", "awaited-host", "expected-host-id", "expected-computer", "expected-host", "computer-id", "computerId", "computer", "host-id", "hostId", "host"]);
    const primary = names[0] || "unknown-computer";
    return fail("WAITING_FOR_COMPUTER", "WAITING_FOR_COMPUTER: waiting for computer " + primary + " (" + (names.length > 0 ? names.join(", ") : primary) + ")", { "awaited-computer": primary, awaitedComputer: primary, "waiting-for-computer": primary, computer: primary, "host-id": primary, hostId: primary });
  }
  const stalledFlagKeys = ["stalled", "run-stalled", "is-stalled", "stalled-run"];
  let stalledFlag = false;
  for (const src of [run, live]) {
    for (const k of stalledFlagKeys) {
      if (getField(src, [k]) === true) stalledFlag = true;
    }
  }
  const stalledStatus = statuses.some((s) => s.includes("stall"));
  if (stalledFlag || stalledStatus) {
    const places = collectText([run, live], ["stalled-place", "stalled-at", "stalled-position", "stall-place", "place", "position", "current-place", "last-place", "kept-place", "step", "location", "phase"]);
    const primary = places[0] || "unknown-place";
    return fail("RUN_STALLED", "RUN_STALLED: run stalled at " + primary + " (" + (places.length > 0 ? places.join(", ") : primary) + ")", { "stalled-place": primary, stalledPlace: primary, place: primary, position: places[1] || primary });
  }
  const effTask = runTask || liveTask;
  const effHost = runHost || liveHost;
  if (!effTask || !effHost) return fail("MISSING_IDENTITY", "MISSING_IDENTITY: task and host-id are required");
  if (runRunId !== liveRunId || runCorr !== liveCorr || (runHost && liveHost && runHost !== liveHost)) {
    return fail("MISSING_IDENTITY", "MISSING_IDENTITY: identity mismatch between run and live-status");
  }
  if (runAccount !== liveAccount || (runTask && liveTask && runTask !== liveTask)) {
    return fail("SCOPE_UNAUTHORIZED", "SCOPE_UNAUTHORIZED: account or task scope mismatch between run and live-status");
  }
  const expectedAccount = collectText([input, run, live], ["expected-account", "authorized-account", "required-account", "allowed-account", "scope-account"])[0] || "";
  if (expectedAccount && expectedAccount !== runAccount) return fail("SCOPE_UNAUTHORIZED", "SCOPE_UNAUTHORIZED: account is not authorized for this scope");
  const expectedTask = collectText([input, run, live], ["expected-task", "authorized-task", "required-task", "allowed-task"])[0] || "";
  if (expectedTask && expectedTask !== effTask) return fail("SCOPE_UNAUTHORIZED", "SCOPE_UNAUTHORIZED: task is not authorized for this scope");
  const receiptKeys = ["host-receipt", "hostReceipt", "host_receipt", "receipt-id", "receiptId", "receipt"];
  const runReceiptRaw = getField(run, receiptKeys);
  const liveReceiptRaw = getField(live, receiptKeys);
  const runReceipt = text(runReceiptRaw);
  const liveReceipt = text(liveReceiptRaw);
  if (!runReceipt || !liveReceipt || runReceipt !== liveReceipt) {
    return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: matching trusted host receipt is required");
  }
  for (const src of [run, live]) {
    if (getField(src, ["trusted", "host-receipt-trusted", "receipt-trusted"]) === false) {
      return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt is not trusted");
    }
  }
  const badReceipt = ["missing", "none", "pending", "awaiting", "waiting", "rejected", "revoked", "untrusted", "invalid", "failed", "not-received", "not-trusted", "absent"];
  const receiptStatuses = [norm(getField(run, ["receipt-status", "receiptStatus", "host-receipt-status"])), norm(getField(live, ["receipt-status", "receiptStatus", "host-receipt-status"]))];
  if (isRecord(runReceiptRaw)) receiptStatuses.push(norm(getField(runReceiptRaw, ["status", "state", "receipt-status", "trusted-status"])));
  if (isRecord(liveReceiptRaw)) receiptStatuses.push(norm(getField(liveReceiptRaw, ["status", "state", "receipt-status", "trusted-status"])));
  for (const s of receiptStatuses) {
    if (s && badReceipt.includes(s)) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt is not trusted");
  }
  for (const rawReceipt of [runReceiptRaw, liveReceiptRaw]) {
    if (isRecord(rawReceipt)) {
      if (getField(rawReceipt, ["trusted"]) === false) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt is not trusted");
      const rRun = text(getField(rawReceipt, runIdKeys));
      if (rRun && rRun !== runRunId) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt does not match run");
      const rAccount = text(getField(rawReceipt, accountKeys));
      if (rAccount && rAccount !== runAccount) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt does not match run");
      const rHost = text(getField(rawReceipt, hostKeys));
      if (rHost && effHost && rHost !== effHost) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: host receipt does not match run");
    }
  }
  let runTiming = text(getField(run, ["received-at", "receivedAt"]));
  if (!runTiming && isRecord(runReceiptRaw)) runTiming = text(getField(runReceiptRaw, ["received-at", "receivedAt"]));
  let liveTiming = text(getField(live, ["received-at", "receivedAt", "last-receipt-at", "lastReceiptAt"]));
  if (!liveTiming && isRecord(liveReceiptRaw)) liveTiming = text(getField(liveReceiptRaw, ["received-at", "receivedAt", "last-receipt-at", "lastReceiptAt"]));
  if (!runTiming && !liveTiming) return fail("HOST_RECEIPT_MISSING", "HOST_RECEIPT_MISSING: matching trusted host receipt is required");
  return { run: sanitize(run), "live-status": sanitize(live) };
}