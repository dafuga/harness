export async function executeVerifyWriteReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const AUTHORIZED = "projects:write";
  type Code = "NOT_MEMBER" | "FORBIDDEN_SCOPE" | "MISSING_RECEIPT" | "RECEIPT_MISMATCH" | "HOST_READ_FAILED";
  function fail(code: Code, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRec(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function pick(o: Record<string, unknown>, names: string[]): unknown {
    for (const n of names) { if (o[n] !== undefined && o[n] !== null) return o[n]; }
    return undefined;
  }
  function str(v: unknown): string {
    if (typeof v === "string") return v.trim();
    if (typeof v === "number" || typeof v === "boolean") return String(v).trim();
    return "";
  }
  function key(v: unknown): string {
    const s = str(v).toLowerCase();
    let out = "";
    for (const ch of s) { const c = ch.charCodeAt(0); if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) out += ch; }
    return out;
  }
  function scopes(v: unknown): string[] {
    if (Array.isArray(v)) return v.map((x) => str(x)).filter((x) => x.length > 0);
    const s = str(v); return s ? [s] : [];
  }
  function canonOp(raw: unknown, endpointRaw: unknown): string {
    const k = key(raw);
    const e = str(endpointRaw).toLowerCase();
    if (k.indexOf("invit") >= 0 || e.indexOf("invitation") >= 0) return "inviteProjectMember";
    if (k.indexOf("create") >= 0 || e === "/api/projects" || e === "/api/projects/") return "createProject";
    return "";
  }
  function normEndpoint(v: unknown): string {
    let s = str(v);
    while (s.length > 1 && s.charAt(s.length - 1) === "/") s = s.slice(0, -1);
    return s;
  }
  function memberList(o: Record<string, unknown>): string[] {
    const v = pick(o, ["members", "memberIds", "memberActors", "projectMembers", "teamMembers", "allowedActors"]);
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const item of v) {
      if (isRec(item)) { const s = str(pick(item, ["actor", "actorId", "id", "userId", "name"])); if (s) out.push(s); }
      else { const s = str(item); if (s) out.push(s); }
    }
    return out;
  }
  function memberFlag(o: Record<string, unknown>): boolean | undefined {
    const v = pick(o, ["isMember", "member", "isProjectMember", "membershipConfirmed"]);
    if (typeof v === "boolean") return v;
    const s = str(v).toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
    return undefined;
  }
  function hostFailed(r: Record<string, unknown>): boolean {
    const hf = pick(r, ["hostReadFailed", "readFailed", "hostFailed"]);
    if (hf === true || str(hf).toLowerCase() === "true") return true;
    const ev = pick(r, ["error", "errorCode", "failureCode", "hostError"]);
    if (typeof ev === "string" && ev.trim().length > 0) return true;
    if (isRec(ev)) return true;
    if (ev === true) return true;
    if (r["ok"] === false || r["success"] === false) return true;
    const st = str(pick(r, ["status", "outcome"])).toLowerCase();
    if (st === "failed" || st === "failure" || st === "error" || st === "host_read_failed" || st === "hostreadfailed" || st === "unavailable") return true;
    return false;
  }
  function flatten(r: Record<string, unknown>): Record<string, unknown> {
    let out: Record<string, unknown> = { ...r };
    const nestedNames = ["receipt", "data", "result", "payload", "hostReceipt"];
    for (const n of nestedNames) { const nested = r[n]; if (isRec(nested)) out = { ...nested, ...out }; }
    return out;
  }
  function uniq(vals: string[]): string[] {
    const out: string[] = [];
    for (const v of vals) { if (v && out.indexOf(v) < 0) out.push(v); }
    return out;
  }
  if (!isRec(input)) fail("MISSING_RECEIPT", "missing input");
  const intentsRaw = pick(input, ["write-intents", "writeIntents", "write_intents"]);
  const projectReceiptRaw = pick(input, ["projectWriteReceipt", "project_write_receipt", "projectReceipt"]);
  const invitationReceiptRaw = pick(input, ["invitationWriteReceipt", "invitation_write_receipt", "invitationReceipt"]);
  if (!Array.isArray(intentsRaw) || intentsRaw.length === 0) fail("MISSING_RECEIPT", "missing write-intents");
  const records: Record<string, unknown>[] = [];
  for (const intentRaw of intentsRaw) {
    if (!isRec(intentRaw)) fail("RECEIPT_MISMATCH", "write intent is not an object");
    const intentOp = canonOp(pick(intentRaw, ["type", "operation", "action", "kind", "intentType", "writeType"]), pick(intentRaw, ["endpoint", "path", "route", "url"]));
    if (!intentOp) fail("RECEIPT_MISMATCH", "unknown write operation");
    const receiptSlot = intentOp === "createProject" ? "projectWriteReceipt" : "invitationWriteReceipt";
    const receiptRaw0 = intentOp === "createProject" ? projectReceiptRaw : invitationReceiptRaw;
    if (receiptRaw0 === undefined || receiptRaw0 === null || (typeof receiptRaw0 === "string" && receiptRaw0.trim() === "")) fail("MISSING_RECEIPT", "missing " + receiptSlot);
    let receiptRaw: unknown = receiptRaw0;
    if (typeof receiptRaw0 === "string") { try { receiptRaw = JSON.parse(receiptRaw0); } catch { fail("HOST_READ_FAILED", "host receipt is not readable"); } }
    if (!isRec(receiptRaw)) fail("HOST_READ_FAILED", "host receipt is not an object");
    if (hostFailed(receiptRaw)) fail("HOST_READ_FAILED", "host read failed for " + receiptSlot);
    const receipt = flatten(receiptRaw);
    if (hostFailed(receipt)) fail("HOST_READ_FAILED", "host read failed for " + receiptSlot);
    const intentActor = str(pick(intentRaw, ["actor", "actorId", "userId", "createdBy", "requestedBy", "inviter", "sender"]));
    const intentProject = str(pick(intentRaw, ["project", "projectId", "project_id", "projectSlug", "projectName", "projectKey"]));
    const intentCorr = str(pick(intentRaw, ["correlationId", "correlation_id", "correlationID", "requestId", "request_id", "traceId"]));
    const intentScopes = scopes(pick(intentRaw, ["scope", "scopes", "authorizedScope", "permission", "permissions", "grantedScope"]));
    const intentMethod = str(pick(intentRaw, ["method", "httpMethod", "verb"])).toUpperCase();
    const intentEndpoint = normEndpoint(pick(intentRaw, ["endpoint", "path", "route", "url", "apiPath"]));
    if (!intentActor) fail("NOT_MEMBER", "intent actor is missing");
    const flagI = memberFlag(intentRaw); const flagR = memberFlag(receipt);
    if (flagI === false || flagR === false) fail("NOT_MEMBER", "actor is not a project member");
    if (memberList(intentRaw).length > 0 && memberList(intentRaw).indexOf(intentActor) < 0) fail("NOT_MEMBER", "actor is not a project member");
    if (memberList(receipt).length > 0 && memberList(receipt).indexOf(intentActor) < 0) fail("NOT_MEMBER", "actor is not a project member");
    if (intentScopes.length === 0 || intentScopes.indexOf(AUTHORIZED) < 0) fail("FORBIDDEN_SCOPE", "intent scope is not authorized");
    const receiptScopes = scopes(pick(receipt, ["scope", "scopes", "authorizedScope", "permission", "permissions", "grantedScope"]));
    if (receiptScopes.length === 0 || receiptScopes.indexOf(AUTHORIZED) < 0) fail("FORBIDDEN_SCOPE", "receipt scope is not authorized");
    if (intentScopes.length === 1 && receiptScopes.indexOf(intentScopes[0]) < 0) fail("FORBIDDEN_SCOPE", "receipt scope does not match intent scope");
    const receiptActor = str(pick(receipt, ["actor", "actorId", "userId", "createdBy", "requestedBy", "inviter", "sender"]));
    const receiptProject = str(pick(receipt, ["project", "projectId", "project_id", "projectSlug", "projectName", "projectKey"]));
    const receiptCorr = str(pick(receipt, ["correlationId", "correlation_id", "correlationID", "requestId", "request_id", "traceId"]));
    if (!intentCorr || !receiptCorr || receiptCorr !== intentCorr) fail("RECEIPT_MISMATCH", "correlation id mismatch");
    if (!intentProject || !receiptProject || receiptProject !== intentProject) fail("RECEIPT_MISMATCH", "project mismatch");
    if (!receiptActor || receiptActor !== intentActor) fail("RECEIPT_MISMATCH", "actor mismatch");
    const receiptOp = canonOp(pick(receipt, ["type", "receiptType", "operation", "action", "kind", "intentType", "writeType"]), pick(receipt, ["endpoint", "path", "route", "url"]));
    if (receiptOp && receiptOp !== intentOp) fail("RECEIPT_MISMATCH", "receipt operation mismatch");
    const receiptMethod = str(pick(receipt, ["method", "httpMethod", "verb"])).toUpperCase();
    if (intentMethod && receiptMethod && receiptMethod !== intentMethod) fail("RECEIPT_MISMATCH", "method mismatch");
    const receiptEndpoint = normEndpoint(pick(receipt, ["endpoint", "path", "route", "url", "apiPath"]));
    if (intentEndpoint && receiptEndpoint && receiptEndpoint !== intentEndpoint) fail("RECEIPT_MISMATCH", "endpoint mismatch");
    const trustedVal = pick(receipt, ["trusted", "isTrusted", "hostTrusted"]);
    if (trustedVal === false || str(trustedVal).toLowerCase() === "false") fail("RECEIPT_MISMATCH", "receipt is not trusted");
    const status = str(pick(receipt, ["status", "outcome"])).toLowerCase();
    if (status) { const okStatus = ["success", "succeeded", "ok", "created", "completed", "complete", "verified", "accepted", "done", "confirmed"]; if (okStatus.indexOf(status) < 0) fail("RECEIPT_MISMATCH", "receipt status is not successful"); }
    const receiptId = str(pick(receipt, ["receiptId", "receipt_id", "hostReceiptId", "confirmationId", "id"]));
    const record: Record<string, unknown> = { ...receipt, type: intentOp, operation: intentOp, method: intentMethod || receiptMethod || "POST", endpoint: intentEndpoint || receiptEndpoint, project: intentProject, projectId: intentProject, actor: intentActor, actorId: intentActor, scope: AUTHORIZED, scopes: intentScopes, correlationId: intentCorr, receiptId: receiptId || null, receiptSlot: receiptSlot, verified: true, trusted: true, status: status || "success" };
    records.push(record);
  }
  const first = records[0];
  function bySlot(slot: string): Record<string, unknown> | null { for (const rec of records) { if (rec["receiptSlot"] === slot) return rec; } return null; }
  const verifiedData: Record<string, unknown> = { verified: true, correlationId: str(first["correlationId"]), correlationIds: uniq(records.map((r) => str(r["correlationId"]))), actor: str(first["actor"]), actors: uniq(records.map((r) => str(r["actor"]))), project: str(first["project"]), projects: uniq(records.map((r) => str(r["project"]))), scope: AUTHORIZED, scopes: [AUTHORIZED], writes: records, receipts: records, projectWriteReceipt: bySlot("projectWriteReceipt"), invitationWriteReceipt: bySlot("invitationWriteReceipt"), count: records.length };
  return { "verified-write-data": verifiedData };
}