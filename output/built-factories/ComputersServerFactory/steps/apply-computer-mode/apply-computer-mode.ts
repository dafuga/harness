export async function executeApplyComputerMode(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function rec(v: unknown): Record<string, unknown> {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    return {};
  }
  function strVal(...vals: unknown[]): string | null {
    for (const v of vals) {
      if (typeof v === "string" && v.trim() !== "") return v.trim();
      if (typeof v === "number" && Number.isFinite(v)) return String(v);
    }
    return null;
  }
  function numVal(v: unknown): number | null {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
    return null;
  }
  function firstNum(obj: Record<string, unknown>, keys: string[]): number | null {
    for (const k of keys) {
      const n = numVal(obj[k]);
      if (n !== null) return n;
    }
    return null;
  }
  function countFrom(v: unknown): number | null {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (Array.isArray(v)) return v.length;
    if (v !== null && typeof v === "object") {
      const o = v as Record<string, unknown>;
      return firstNum(o, ["count", "total", "length"]);
    }
    return null;
  }
  function pickCount(obj: Record<string, unknown>, keys: string[]): number {
    for (const k of keys) {
      const c = countFrom(obj[k]);
      if (c !== null) return c;
    }
    const nestedList = [rec(obj.counts), rec(obj.active)];
    for (const nested of nestedList) {
      for (const k of keys) {
        const c = countFrom(nested[k]);
        if (c !== null) return c;
      }
    }
    return 0;
  }
  function norm(s: string | null): string {
    if (s === null) return "";
    return s.trim().toLowerCase().replace(/[_\s]+/g, "-");
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("UNAUTHORIZED", "missing inputs for apply computer mode");
  }
  const modeRaw = input["computer-mode"] ?? input["computerMode"] ?? input["mode"];
  const reportRaw = input["computer-report"] ?? input["computerReport"] ?? input["report"];
  const timerRaw = input["timer-owner"] ?? input["timerOwner"] ?? input["owner"];
  if (modeRaw === undefined || modeRaw === null || modeRaw === "") fail("UNAUTHORIZED", "missing computer-mode");
  if (reportRaw === undefined || reportRaw === null || reportRaw === "") fail("REVISION_CONFLICT", "missing computer-report");
  if (timerRaw === undefined || timerRaw === null || timerRaw === "") fail("UNAUTHORIZED", "missing timer-owner");
  const modeObj: Record<string, unknown> = typeof modeRaw === "string" ? { mode: modeRaw } : rec(modeRaw);
  const desiredRaw = strVal(modeObj.mode, modeObj.desiredMode, modeObj.targetMode, modeObj.action, modeObj.intent, modeObj.value, modeObj.kind);
  if (desiredRaw === null) fail("UNAUTHORIZED", "missing mode value in computer-mode");
  const d = norm(desiredRaw);
  let desired: "pause" | "drain" | "resume";
  if (d === "drain" || d === "draining" || d === "pause-when-drained" || d === "graceful-pause" || d === "drain-and-pause" || d === "pause-when-idle" || d.includes("drain")) {
    desired = "drain";
  } else if (d === "resume" || d === "resumed" || d === "active" || d === "run" || d === "running" || d === "unpause" || d.includes("resume") || d.includes("unpause")) {
    desired = "resume";
  } else if (d === "pause" || d === "paused" || d === "pause-now" || d === "immediate-pause" || d.includes("pause")) {
    desired = "pause";
  } else {
    fail("UNAUTHORIZED", "unsupported computer mode: " + desiredRaw);
  }
  const ownerObj: Record<string, unknown> = typeof timerRaw === "string" ? { id: timerRaw, ownerId: timerRaw } : rec(timerRaw);
  const keyObj = rec(ownerObj.key);
  const keyStatus = norm(strVal(ownerObj.keyStatus, ownerObj.keyState, keyObj.status, keyObj.state, ownerObj.status, ownerObj.state));
  if (ownerObj.revoked === true || ownerObj.keyRevoked === true || keyStatus.includes("revoked") || keyStatus.includes("expired") || keyStatus.includes("disabled") || keyStatus.includes("suspended")) {
    fail("REVOKED_KEY", "timer-owner key is not active");
  }
  if (ownerObj.authorized === false || ownerObj.authorised === false) fail("UNAUTHORIZED", "timer-owner is not authorized");
  const role = norm(strVal(ownerObj.role));
  if (role === "viewer" || role === "readonly" || role === "read-only") fail("UNAUTHORIZED", "timer-owner role cannot change computer mode");
  const reportObj: Record<string, unknown> = typeof reportRaw === "string" ? { id: reportRaw, computerId: reportRaw } : rec(reportRaw);
  const computerId = strVal(reportObj.id, reportObj.computerId, reportObj.computer_id, modeObj.computerId);
  const statusRaw = strVal(reportObj.status, reportObj.state, reportObj.lifecycle);
  const currentModeRaw = strVal(reportObj.currentMode, reportObj.mode, reportObj.desiredMode, statusRaw);
  const cNorm = norm(currentModeRaw);
  if (cNorm === "stopped" || cNorm === "offline" || cNorm === "decommissioned" || cNorm === "terminated" || cNorm.includes("stopped") || cNorm.includes("offline") || cNorm.includes("decommissioned")) {
    fail("COMPUTER_STOPPED", "computer is stopped");
  }
  const expectedRevision = firstNum(modeObj, ["expectedRevision", "expectedVersion", "baseRevision", "revision"]);
  const currentRevision = firstNum(reportObj, ["revision", "currentRevision", "version", "revisionNumber"]);
  if (expectedRevision !== null && currentRevision !== null && expectedRevision !== currentRevision) {
    fail("REVISION_CONFLICT", "computer-report revision does not match expected revision");
  }
  const activeAgents = pickCount(reportObj, ["activeAgents", "activeAgentCount", "runningAgents", "agentsRunning", "activeAgentIds", "agentCount", "agents"]);
  const activeTests = pickCount(reportObj, ["activeTests", "activeTestCount", "runningTests", "testsRunning", "activeTestIds", "testCount", "tests"]);
  const activeTotal = activeAgents + activeTests;
  let current: "paused" | "draining" | "active" | "unknown" = "unknown";
  if (cNorm.includes("drain")) current = "draining";
  else if (cNorm.includes("paus")) current = "paused";
  else if (cNorm !== "") current = "active";
  let status: "accepted" | "refused" = "accepted";
  let reason: string | null = null;
  let reasonCode: string | null = null;
  let targetMode = "active";
  let acceptNewWork = true;
  let pauseWhenDrained = false;
  let pauseNow = false;
  if (desired === "resume") {
    if (current === "active") {
      status = "refused";
      reason = "computer is already active";
      targetMode = "active";
      acceptNewWork = true;
    } else {
      targetMode = "active";
      acceptNewWork = true;
    }
  } else if (desired === "pause") {
    if (current === "paused") {
      status = "refused";
      reason = "computer is already paused";
      targetMode = "paused";
      acceptNewWork = false;
    } else {
      targetMode = "paused";
      acceptNewWork = false;
      pauseNow = true;
    }
  } else {
    if (current === "paused") {
      status = "refused";
      reason = "computer is already paused";
      targetMode = "paused";
      acceptNewWork = false;
    } else if (current === "draining") {
      status = "refused";
      reason = "computer is already draining";
      reasonCode = "COMPUTER_DRAINING";
      targetMode = "draining";
      acceptNewWork = false;
      pauseWhenDrained = true;
    } else {
      acceptNewWork = false;
      pauseWhenDrained = true;
      pauseNow = activeTotal === 0;
      targetMode = activeTotal === 0 ? "paused" : "draining";
    }
  }
  const timerOwner = strVal(ownerObj.id, ownerObj.ownerId, ownerObj.name);
  const nextRevision = status === "accepted" && currentRevision !== null ? currentRevision + 1 : currentRevision;
  const result: Record<string, unknown> = {
    status: status,
    intent: desired,
    computerId: computerId,
    timerOwner: timerOwner,
    previousMode: currentModeRaw,
    targetMode: targetMode,
    reason: reason,
    reasonCode: reasonCode,
    acceptNewWork: acceptNewWork,
    pauseWhenDrained: pauseWhenDrained,
    pauseNow: pauseNow,
    activeAgents: activeAgents,
    activeTests: activeTests,
    revision: currentRevision,
    nextRevision: nextRevision,
    endpoint: computerId !== null ? "POST /api/computers/" + computerId + "/mode" : "POST /api/computers/:id/mode"
  };
  return { "accepted-or-refused": result };
}
