export async function executeEmitApprovalIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string): never {
    const e = new Error(code) as Error & { code: string };
    e.code = code;
    throw e;
  }
  function isObj(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function firstString(...vals: unknown[]): string | undefined {
    for (const v of vals) {
      if (typeof v === "string" && v.trim() !== "") return v.trim();
      if (typeof v === "number" && isFinite(v)) return String(v);
    }
    return undefined;
  }
  function normKey(k: string): string {
    return k.toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  const secretKeys = new Set(["secret", "password", "passwd", "pwd", "apikey", "privatekey", "accesstoken", "authtoken", "refreshtoken", "sessiontoken", "token", "credential", "credentials", "authorization", "cookie", "clientsecret", "signingkey", "secretkey", "encryptionkey", "masterkey", "otp", "totp"]);
  function isRedactedText(s: string): boolean {
    const l = s.toLowerCase();
    return s.includes("•••") || s.includes("***") || l.includes("[redacted]") || l === "redacted" || l === "masked";
  }
  function looksSecretText(s: string): boolean {
    if (s.includes("-----BEGIN") && s.includes("PRIVATE KEY")) return true;
    if (s.includes("sk-live-") || s.includes("sk-test-") || s.includes("sk-proj-") || s.includes("sk-ant-") || s.includes("ghp_") || s.includes("github_pat_") || s.includes("AKIA") || s.includes("xoxb-") || s.includes("xoxp-")) return true;
    const l = s.toLowerCase();
    return l.includes("bearer ") || l.includes("password=") || l.includes("password:") || l.includes("api_key=") || l.includes("apikey=") || l.includes("secret=") || l.includes("access_token=");
  }
  function scanSecret(v: unknown, key: string, depth: number): boolean {
    if (depth > 8) return false;
    if (typeof v === "string") {
      if (isRedactedText(v)) return false;
      if (secretKeys.has(normKey(key)) && v.trim() !== "") return true;
      return looksSecretText(v);
    }
    if (typeof v === "number") return secretKeys.has(normKey(key));
    if (Array.isArray(v)) return v.some((x) => scanSecret(x, key, depth + 1));
    if (isObj(v)) return Object.keys(v).some((k) => scanSecret(v[k], k, depth + 1));
    return false;
  }
  function collectScopes(v: unknown, out: string[]): void {
    if (typeof v === "string") { if (v.trim() !== "") out.push(v.trim()); return; }
    if (Array.isArray(v)) { v.forEach((x) => collectScopes(x, out)); return; }
    if (isObj(v)) {
      Object.keys(v).forEach((k) => {
        const val = v[k];
        if (val === false || val === null || val === undefined) return;
        if (val === true) out.push(k);
        else { collectScopes(val, out); if (typeof val === "object") out.push(k); }
      });
      return;
    }
    if (v === true) out.push("*");
  }
  function scopeMatches(a: string, b: string): boolean {
    const x = a.trim().toLowerCase();
    const y = b.trim().toLowerCase();
    if (x === "" || y === "") return false;
    if (x === "*" || y === "*") return true;
    return x === y || x.includes(y) || y.includes(x);
  }
  function matchesId(r: Record<string, unknown>, id: string): boolean {
    return [r.id, r.requestId].some((v) => (typeof v === "string" && v === id) || (typeof v === "number" && String(v) === id));
  }
  const correlationId = firstString(input.correlationId, input.correlationID, input["correlation-id"]);
  if (!correlationId) fail("MISSING_CORRELATION_ID");
  const rawReqs = input.requestsToShow;
  let requests: unknown[] = [];
  if (Array.isArray(rawReqs)) requests = rawReqs;
  else if (isObj(rawReqs)) requests = [rawReqs];
  if (scanSecret(requests, "", 0)) fail("SECRET_IN_REQUEST");
  let selRaw: unknown = input.selection;
  if (Array.isArray(selRaw)) {
    if (selRaw.length !== 1) fail("APPROVAL_NOT_SELECTED");
    selRaw = selRaw[0];
  }
  let sel: Record<string, unknown> = {};
  if (typeof selRaw === "string") sel = { requestId: selRaw };
  else if (isObj(selRaw)) sel = selRaw;
  const selReq = isObj(sel.request) ? sel.request : {};
  const selNested = isObj(sel.selected) ? sel.selected : {};
  const selectedId = firstString(sel.requestId, sel.selectedRequestId, sel.id, sel.selectedId, sel.approvalRequestId, selReq.requestId, selReq.id, selNested.requestId, selNested.id, typeof sel.selected === "string" ? sel.selected : undefined, sel.value, sel.choice);
  let tentative: Record<string, unknown> | undefined;
  if (selectedId) {
    for (const r of requests) { if (isObj(r) && matchesId(r, selectedId)) { tentative = r; break; } }
  }
  const authScopes: string[] = [];
  collectScopes(input.authorizedScope, authScopes);
  if (authScopes.length === 0) collectScopes(input.authorizedScopes, authScopes);
  const requestedScope = firstString(sel.scope, sel.requestedScope, tentative ? tentative.scope : undefined, tentative ? tentative.requestedScope : undefined, input.scope, input.requestedScope);
  if (authScopes.length === 0) fail("UNAUTHORIZED_SCOPE");
  if (requestedScope) {
    if (!authScopes.some((a) => scopeMatches(a, requestedScope))) fail("UNAUTHORIZED_SCOPE");
  } else if (!authScopes.includes("*")) {
    const joined = authScopes.join(" ").toLowerCase();
    const tokens = ["vault", "securebrowser", "secure-browser", "factory", "approval", "emit", "intent"];
    if (!tokens.some((t) => joined.includes(t))) fail("UNAUTHORIZED_SCOPE");
  }
  if (!selectedId) fail("APPROVAL_NOT_SELECTED");
  if (!tentative) fail("APPROVAL_NOT_SELECTED");
  const selected = tentative;
  const expiryRaw = firstString(selected.expiresAt, selected.expiry, selected.expires, selected.expiration, selected.expireAt);
  if (expiryRaw) {
    const t = Date.parse(expiryRaw);
    if (isNaN(t) || t <= Date.now()) fail("APPROVAL_NOT_SELECTED");
  }
  const statusRaw = firstString(selected.status, selected.state, selected.approvalState);
  if (statusRaw) {
    const st = statusRaw.toLowerCase();
    const terminal = ["approved", "rejected", "denied", "completed", "consumed", "expired", "cancelled", "canceled", "revoked"];
    if (terminal.includes(st)) fail("APPROVAL_NOT_SELECTED");
  }
  const hostCandidates: unknown[] = [input.hostReceipt, sel.hostReceipt, selected.hostReceipt, input.receipt, sel.receipt, selected.receipt, isObj(input.host) ? input.host.receipt : undefined, isObj(sel.host) ? sel.host.receipt : undefined, input.hostReceiptId, sel.hostReceiptId, selected.hostReceiptId, input.receiptId, sel.receiptId, selected.receiptId, input.hostConfirmation, sel.hostConfirmation, selected.hostConfirmation];
  let receipt: Record<string, unknown> | undefined;
  for (const c of hostCandidates) {
    if (typeof c === "string" && c.trim() !== "") { receipt = { id: c.trim() }; break; }
    if (isObj(c) && Object.keys(c).length > 0) { receipt = c; break; }
    if (c === true) { receipt = { confirmed: true }; break; }
  }
  if (!receipt) fail("MISSING_HOST_RECEIPT");
  const corrCandidates: unknown[] = [selected.correlationId, selected.correlationID, sel.correlationId, sel.correlationID, receipt.correlationId, receipt.correlationID, selected.hostCorrelationId, receipt.hostCorrelationId];
  for (const c of corrCandidates) {
    if (c !== undefined && c !== null && String(c) !== correlationId) fail("CORRELATION_MISMATCH");
  }
  const receiptReq = firstString(receipt.requestId, receipt.selectedRequestId, receipt.approvalRequestId);
  if (receiptReq && receiptReq !== selectedId) fail("CORRELATION_MISMATCH");
  const receiptId = firstString(receipt.id, receipt.receiptId, receipt.hostReceiptId);
  const redactedLabel = firstString(selected.redactedLabel, selected.label, selected.redactedTitle, selected.title) || ("Request " + selectedId);
  const scopeOut = requestedScope || authScopes[0] || "service.vaultfactory-emit-approval-intent";
  const approvalIntent: Record<string, unknown> = {
    type: "approval-intent",
    intentType: "EmitApprovalIntent",
    kind: "approval-intent",
    service: "service.vaultfactory-emit-approval-intent",
    operation: "EmitApprovalIntent",
    action: "emit-approval-intent",
    contracts: ["VaultServerFactory", "SecureBrowserServerFactory"],
    factoryContract: "VaultServerFactory",
    secondaryFactoryContract: "SecureBrowserServerFactory",
    requestId: selectedId,
    id: selectedId,
    redactedLabel: redactedLabel,
    label: redactedLabel,
    status: "pending-review",
    state: "pending-review",
    approvalState: "not-approved",
    decision: "pending",
    approved: false,
    needsReview: true,
    scope: scopeOut,
    requestedScope: scopeOut,
    authorizedScope: authScopes,
    authorizedScopes: authScopes,
    correlationId: correlationId,
    expiresAt: expiryRaw,
    expiry: expiryRaw,
    hostReceiptId: receiptId,
    receiptId: receiptId,
    hostReceipt: { id: receiptId, requestId: selectedId, correlationId: correlationId, status: firstString(receipt.status, receipt.state) },
    redacted: true,
    containsSecrets: false,
    containsSecret: false,
    sourceStatus: firstString(selected.status, selected.state),
    createdAt: new Date().toISOString()
  };
  return { approvalIntent: approvalIntent };
}
