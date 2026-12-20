export async function executeProjectLiveStatus(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string, extra?: Record<string, unknown>): never => {
    const error: any = new Error(message);
    error.code = code;
    if (extra) {
      for (const key of Object.keys(extra)) error[key] = extra[key];
    }
    throw error;
  };
  const asRecord = (value: unknown): Record<string, any> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, any>) : null;
  const asText = (value: unknown): string => typeof value === "string" ? value.trim() : "";
  const pick = (rec: Record<string, any> | null, keys: string[]): unknown => {
    if (!rec) return undefined;
    for (const key of keys) {
      if (rec[key] !== undefined) return rec[key];
    }
    return undefined;
  };
  const asList = (value: unknown): Record<string, any>[] => {
    if (Array.isArray(value)) {
      const out: Record<string, any>[] = [];
      for (const item of value) {
        const recItem = asRecord(item);
        if (recItem) out.push(recItem);
      }
      return out;
    }
    const rec = asRecord(value);
    if (!rec) return [];
    const listKeys = ["runs", "items", "data", "results", "entries", "feed", "machines", "list"];
    for (const key of listKeys) {
      if (Array.isArray(rec[key])) return asList(rec[key]);
    }
    if (rec.id || rec["run-id"] || rec.runId || rec["machine-id"] || rec.name) return [rec];
    const mapped: Record<string, any>[] = [];
    for (const entry of Object.entries(rec)) {
      const itemRec = asRecord(entry[1]);
      if (itemRec) mapped.push({ id: entry[0], ...itemRec });
      else if (typeof entry[1] === "string") mapped.push({ id: entry[0], status: entry[1] });
    }
    return mapped;
  };
  const validatedRaw = asRecord(pick(input as Record<string, any>, ["validated-request", "validatedRequest", "validated_request", "validated"]));
  if (!validatedRaw) fail("MISSING_IDENTITY", "Missing validated-request account identity for scope checking on reads.");
  const validated = validatedRaw as Record<string, any>;
  const account = asText(validated.account);
  const checks = asRecord(validated.checks);
  if (!account || (checks && checks.identity === false)) {
    fail("MISSING_IDENTITY", "Missing account identity in validated-request for scope checking on reads.");
  }
  const action = asRecord(validated.action);
  const neededScope = asText(pick(action, ["scope"])) || "hub:read";
  const scopeRaw = pick(validated, ["authorized-scope", "authorizedScope", "scopes"]);
  const scopes: string[] = Array.isArray(scopeRaw) ? scopeRaw.map((s) => String(s)) : typeof scopeRaw === "string" && scopeRaw ? [scopeRaw] : typeof validated.scope === "string" ? [validated.scope] : [];
  const scopeOk = scopes.includes(neededScope) || scopes.includes("*") || scopes.includes("hub:*");
  if (!scopeOk || (checks && checks.scope === false)) {
    fail("SCOPE_UNAUTHORIZED", "Account " + account + " is not authorized for scope " + neededScope + " on reads.");
  }
  const hostIdentity = asRecord(pick(validated, ["host-identity", "hostIdentity", "host"]));
  const receiptText = asText(pick(hostIdentity, ["receipt", "host-receipt", "hostReceipt"])) || asText(pick(validated, ["host-receipt", "hostReceipt", "receipt"]));
  const hostIdText = asText(pick(hostIdentity, ["id", "machine-id", "machineId", "host-id"]));
  if (!receiptText || (hostIdentity && hostIdentity.confirmed === false)) {
    fail("HOST_RECEIPT_MISSING", "Host receipt missing for target machine " + (hostIdText || "unknown") + ".", { machine: hostIdText || undefined });
  }
  const runId = asText(pick(validated, ["run-id", "runId"])) || asText(pick(hostIdentity, ["run-id", "runId"]));
  const runs = asList(pick(input as Record<string, any>, ["runs", "run"]));
  let selectedRun: Record<string, any> | null = null;
  for (const candidate of runs) {
    const cid = asText(pick(candidate, ["run-id", "runId", "id"]));
    if (runId && cid === runId) { selectedRun = candidate; break; }
  }
  if (!selectedRun && runs.length > 0) selectedRun = runs[0];
  if (!selectedRun) selectedRun = { "run-id": runId, id: runId, status: "running" };
  const machines = asList(pick(input as Record<string, any>, ["machines", "machine"]));
  const machineId = asText(pick(selectedRun, ["machine-id", "machineId"])) || asText(pick(selectedRun, ["machine", "host-id", "hostId", "host"])) || hostIdText;
  let selectedMachine: Record<string, any> | null = null;
  for (const candidate of machines) {
    const cid = asText(pick(candidate, ["id", "machine-id", "machineId", "host-id"]));
    const cname = asText(candidate.name);
    const cmachine = asText(pick(candidate, ["machine"]));
    if (machineId && (cid === machineId || cname === machineId || cmachine === machineId)) { selectedMachine = candidate; break; }
  }
  if (selectedMachine) {
    const machineReceiptKnown = "receipt" in selectedMachine || "host-receipt" in selectedMachine;
    const machineReceipt = asText(pick(selectedMachine, ["receipt", "host-receipt", "hostReceipt"]));
    if ((machineReceiptKnown && !machineReceipt) || selectedMachine["receipt-missing"] === true || selectedMachine.receiptMissing === true || selectedMachine.hasReceipt === false) {
      fail("HOST_RECEIPT_MISSING", "Host receipt missing for target machine " + (asText(selectedMachine.name) || asText(selectedMachine.id) || machineId) + ".", { machine: machineId || undefined });
    }
  }
  if (!selectedMachine) {
    const shown = machineId || hostIdText || "unknown";
    fail("WAITING_FOR_COMPUTER", "Waiting for computer " + shown + ": target machine is not available.", { machine: shown, computer: shown });
  }
  const machine = selectedMachine as Record<string, any>;
  const machineStatusRaw = asText(pick(machine, ["status", "state", "availability"]));
  const machineNorm = machineStatusRaw.toLowerCase();
  const machineName = asText(machine.name);
  const machineShownId = asText(machine.id) || asText(pick(machine, ["machine-id", "machineId"])) || machineId;
  const machineDisplay = machineName && machineShownId && machineName !== machineShownId ? machineName + " (" + machineShownId + ")" : (machineName || machineShownId || machineId || "unknown");
  const isAsleepOrDown = machine.available === false || machineNorm.includes("asleep") || machineNorm.includes("sleep") || machineNorm.includes("offline") || machineNorm.includes("unavailable") || machineNorm.includes("not available") || machineNorm === "down" || machineNorm.includes("powered off");
  if (isAsleepOrDown) {
    fail("WAITING_FOR_COMPUTER", "Waiting for computer " + machineDisplay + ": target machine is " + (machineStatusRaw || "unavailable") + " and not available.", { machine: machineShownId, "machine-name": machineName || machineShownId, computer: machineDisplay });
  }
  const feed = asList(pick(input as Record<string, any>, ["run_feed", "run-feed", "runFeed", "feed", "run feed"]));
  const runIdOut = runId || asText(pick(selectedRun, ["run-id", "runId", "id"]));
  const matchedFeed: Record<string, any>[] = [];
  for (const entry of feed) {
    const eid = asText(pick(entry, ["run-id", "runId", "run", "id"]));
    if (!runIdOut || eid === runIdOut) matchedFeed.push(entry);
  }
  const isStalledEntry = (entry: Record<string, any>): boolean => {
    const st = asText(pick(entry, ["status", "state"])).toLowerCase();
    if (entry.stalled === true || entry.stale === true) return true;
    if (entry.responding === false || entry.responsive === false || entry.answering === false) return true;
    if (st.includes("stall") || st.includes("unresponsive") || st.includes("no-response") || st.includes("no response") || st.includes("not responding") || st === "dead") return true;
    const ageKeys = ["seconds-since-last-seen", "age-seconds", "since-last-seen-seconds", "seconds-since-seen"];
    for (const k of ageKeys) {
      const v = entry[k];
      if (typeof v === "number" && v > 300) return true;
    }
    if (typeof entry["heartbeat-age-ms"] === "number" && entry["heartbeat-age-ms"] > 300000) return true;
    if (typeof entry["age-ms"] === "number" && entry["age-ms"] > 300000) return true;
    return false;
  };
  let stalled = matchedFeed.some(isStalledEntry);
  if (!stalled && matchedFeed.length === 0) {
    const rs = asText(pick(selectedRun, ["status", "state"])).toLowerCase();
    if (rs.includes("stall")) stalled = true;
  }
  if (stalled) {
    const stalledRun: Record<string, any> = { ...selectedRun, "run-id": runIdOut, id: runIdOut || asText(selectedRun.id), status: "stalled", stalled: true };
    const stalledLive: Record<string, any> = { status: "stalled", stalled: true, responding: false, "run-id": runIdOut, machine: machineShownId, computer: machineDisplay };
    fail("RUN_STALLED", "Run " + (runIdOut || "unknown") + " stalled: run stopped answering in run_feed.", { run: stalledRun, "live-status": stalledLive, "run-id": runIdOut });
  }
  const runStatus = asText(pick(selectedRun, ["status", "state"])) || "running";
  const runOut: Record<string, any> = { ...selectedRun, status: runStatus, stalled: false };
  if (runIdOut) {
    runOut["run-id"] = runIdOut;
    if (!asText(runOut.id)) runOut.id = runIdOut;
  }
  if (machineShownId) {
    runOut["machine-id"] = machineShownId;
    runOut.machine = machineShownId;
  }
  const liveStatus: Record<string, any> = { status: runStatus, "run-id": runIdOut, running: true, responding: true, stalled: false, machine: machineShownId, computer: machineDisplay };
  if (machineName) liveStatus["machine-name"] = machineName;
  if (hostIdText) liveStatus["host-id"] = hostIdText;
  if (matchedFeed.length > 0) {
    const last = matchedFeed[matchedFeed.length - 1];
    const seen = asText(pick(last, ["last-seen", "lastSeen", "heartbeat", "timestamp", "at"]));
    if (seen) liveStatus["last-seen"] = seen;
    liveStatus["feed-entries"] = matchedFeed.length;
  }
  liveStatus.account = account;
  return { run: runOut, "live-status": liveStatus };
}
