type Rec = Record<string, unknown>;

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRec(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}
function textList(value: unknown): string[] {
  if (typeof value === "string") { const v = text(value); return v ? [v] : []; }
  if (typeof value === "number") { return [String(value)]; }
  if (!Array.isArray(value)) { return []; }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim().length > 0) { out.push(item); }
    else if (typeof item === "number") { out.push(String(item)); }
    else if (isRec(item)) {
      const v = text(item.scope) ?? text(item.name) ?? text(item.id) ?? text(item.permission) ?? text(item.version) ?? (typeof item.version === "number" ? String(item.version) : undefined);
      if (v) { out.push(v); }
    }
  }
  return out;
}
function lowerList(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) { const t = v.trim().toLowerCase(); if (t) { out.push(t); } }
  return out;
}
function scopeMatches(granted: string, needed: string): boolean {
  const g = granted.trim().toLowerCase();
  const n = needed.trim().toLowerCase();
  if (!g || !n) { return false; }
  if (g === "*" || g === "*:*" || g === n) { return true; }
  if (g === "read" && n.endsWith(":read")) { return true; }
  if (g.endsWith(":*") && n.startsWith(g.slice(0, -2) + ":")) { return true; }
  if (g.endsWith("*") && n.startsWith(g.slice(0, -1))) { return true; }
  return false;
}
function grantedScopes(plan: Rec): string[] {
  const raw: string[] = [];
  raw.push(...textList(plan.scope));
  raw.push(...textList(plan.scopes));
  raw.push(...textList(plan.allowedScopes));
  raw.push(...textList(plan.grantedScopes));
  raw.push(...textList(plan.permissions));
  return lowerList(raw);
}
function neededScopes(design: Rec): string[] {
  const raw: string[] = [];
  raw.push(...textList(design.requiredScope));
  raw.push(...textList(design.requiredScopes));
  raw.push(...textList(design.neededScope));
  raw.push(...textList(design.neededScopes));
  raw.push(...textList(design.authorizationScope));
  raw.push(...textList(design.accessScope));
  return lowerList(raw);
}
function designIds(design: unknown): string[] {
  if (typeof design === "string") { return design.trim().length > 0 ? [design] : []; }
  if (typeof design === "number") { return [String(design)]; }
  if (!isRec(design)) { return []; }
  const out: string[] = [];
  const values: unknown[] = [design.designVersionId, design.id, design.versionId, design.designId, design.version, design.versionNumber];
  for (const v of values) {
    if (typeof v === "string" && v.trim().length > 0) { out.push(v); }
    else if (typeof v === "number") { out.push(String(v)); }
  }
  return out;
}
function versionAllowlist(plan: Rec): string[] {
  const raw: string[] = [];
  const fields: string[] = ["authorizedDesignVersions", "authorizedDesignVersionIds", "allowedDesignVersions", "allowedDesignVersionIds", "permittedDesignVersions", "permittedDesignVersionIds", "designVersionIds", "authorizedDesignVersion", "allowedDesignVersion"];
  for (const f of fields) { raw.push(...textList(plan[f])); }
  const out: string[] = [];
  for (const v of raw) { const t = v.trim(); if (t) { out.push(t); } }
  return out;
}
function hasUnresolvedComment(container: Rec): boolean {
  if (container.hasUnresolvedComments === true) { return true; }
  if (typeof container.unresolvedCommentCount === "number" && container.unresolvedCommentCount > 0) { return true; }
  if (typeof container.unresolvedComments === "number" && container.unresolvedComments > 0) { return true; }
  if (Array.isArray(container.unresolvedComments) && container.unresolvedComments.length > 0) { return true; }
  if (!Array.isArray(container.comments)) { return false; }
  for (const comment of container.comments) {
    if (typeof comment === "string" && comment.trim().length > 0) { return true; }
    if (isRec(comment)) {
      if (comment.resolved === false) { return true; }
      const st = text(comment.status)?.toLowerCase() ?? text(comment.state)?.toLowerCase();
      if (st && st !== "resolved" && st !== "closed" && st !== "addressed" && st !== "done" && st !== "complete" && st !== "completed") { return true; }
    }
  }
  return false;
}
function receiptPresent(value: unknown): boolean {
  if (typeof value === "string") { return value.trim().length > 0; }
  if (typeof value === "boolean") { return value; }
  if (typeof value === "number") { return true; }
  if (Array.isArray(value)) {
    for (const item of value) { if (receiptPresent(item)) { return true; } }
    return false;
  }
  if (isRec(value)) {
    if (Object.keys(value).length === 0) { return false; }
    const st = text(value.status)?.toLowerCase() ?? text(value.state)?.toLowerCase();
    if (st === "missing" || st === "absent" || st === "rejected" || st === "denied" || st === "not-received" || st === "not_received") { return false; }
    return true;
  }
  return false;
}
function findReceipt(design: unknown, plan: Rec, input: Rec): unknown {
  const candidates: unknown[] = [];
  if (isRec(design)) {
    candidates.push(design.hostReceipt);
    candidates.push(design.receipt);
    candidates.push(design.hostReceiptId);
    candidates.push(design.receiptId);
    candidates.push(design.receipts);
    candidates.push(design.hostReceipts);
    if (design.hasHostReceipt === true) { candidates.push(true); }
    if (isRec(design.host)) {
      candidates.push(design.host.receipt);
      candidates.push(design.host.hostReceipt);
      candidates.push(design.host.receiptId);
      candidates.push(design.host.hostReceiptId);
    }
  }
  candidates.push(input.hostReceipt);
  candidates.push(input.receipt);
  candidates.push(input.hostReceiptId);
  candidates.push(input.receiptId);
  candidates.push(plan.hostReceipt);
  candidates.push(plan.receipt);
  candidates.push(plan.hostReceiptId);
  candidates.push(plan.receiptId);
  candidates.push(plan.receipts);
  candidates.push(plan.hostReceipts);
  return candidates.find((c) => receiptPresent(c));
}
function receiptIdOf(receipt: unknown): string | null {
  if (typeof receipt === "string" && receipt.trim().length > 0) { return receipt; }
  if (typeof receipt === "number") { return String(receipt); }
  if (isRec(receipt)) { return text(receipt.id) ?? text(receipt.receiptId) ?? text(receipt.hostReceiptId) ?? null; }
  return null;
}
export async function executeProjectDesignToShow(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) { fail("SCOPE_DENIED", "scopedPlan is missing, so the requested design version is not authorized."); }
  const plan = input.scopedPlan;
  if (!isRec(plan)) { fail("SCOPE_DENIED", "scopedPlan is missing, so the requested design version is not authorized."); }
  const design = input.designVersion;
  if (design === undefined || design === null || (typeof design === "string" && design.trim().length === 0) || (isRec(design) && Object.keys(design).length === 0)) {
    fail("MISSING_HOST_RECEIPT", "designVersion is missing, so its host receipt is absent.");
  }
  const designRec: Rec | null = isRec(design) ? design : null;
  const planStatus = text(plan.status)?.toLowerCase();
  if (planStatus === "denied" || planStatus === "revoked" || planStatus === "suspended") { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
  if (plan.authorized === false || plan.allowed === false || plan.accessGranted === false) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
  if (designRec && designRec.authorized === false) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
  if (designRec) {
    const keys: string[] = ["tenantId", "projectId"];
    for (const k of keys) {
      const dv = text(designRec[k]);
      const pv = text(plan[k]);
      if (dv && pv && dv !== pv) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version for this tenant and project."); }
    }
  }
  const allowedVersions = versionAllowlist(plan);
  const ids = designIds(design);
  if (allowedVersions.length > 0 && (ids.length === 0 || !ids.some((id) => allowedVersions.includes(id)))) {
    fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version.");
  }
  const needed = designRec ? neededScopes(designRec) : [];
  const granted = grantedScopes(plan);
  if (needed.length > 0) {
    for (const n of needed) {
      if (!granted.some((g) => scopeMatches(g, n))) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
    }
  } else if (allowedVersions.length === 0) {
    if (granted.length === 0) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
    const readable = granted.some((g) => g === "*" || g === "*:*" || g === "read" || g.endsWith(":read") || g.endsWith(":show") || g.endsWith(":*"));
    if (!readable) { fail("SCOPE_DENIED", "scopedPlan does not authorize the requested design version."); }
  }
  if (hasUnresolvedComment(plan) || (designRec ? hasUnresolvedComment(designRec) : false) || hasUnresolvedComment(input)) {
    fail("UNRESOLVED_COMMENT", "An unresolved comment blocks projecting the requested design version.");
  }
  const receipt = findReceipt(design, plan, input);
  if (!receiptPresent(receipt)) { fail("MISSING_HOST_RECEIPT", "The host receipt for the requested design version is absent."); }
  const correlationId = text(input.correlationId) ?? text(plan.correlationId) ?? (designRec ? text(designRec.correlationId) : undefined);
  if (!correlationId) { fail("MISSING_HOST_RECEIPT", "correlationId is missing, so the host receipt cannot be tied to this request."); }
  const designId = ids.length > 0 ? ids[0] : null;
  let version: string | number | null = designId;
  if (designRec) {
    const vv = designRec.version;
    const vn = designRec.versionNumber;
    if (typeof vv === "string" || typeof vv === "number") { version = vv; }
    else if (typeof vn === "string" || typeof vn === "number") { version = vn; }
  }
  const title = (designRec ? text(designRec.title) ?? text(designRec.name) : undefined) ?? text(plan.title) ?? null;
  const projectId = (designRec ? text(designRec.projectId) : undefined) ?? text(plan.projectId) ?? null;
  const tenantId = (designRec ? text(designRec.tenantId) : undefined) ?? text(plan.tenantId) ?? null;
  const planId = text(plan.id) ?? text(plan.planId) ?? null;
  const status = (designRec ? text(designRec.status) : undefined) ?? "ready";
  const url = designRec ? text(designRec.url) ?? text(designRec.previewUrl) ?? text(designRec.hostUrl) ?? text(designRec.link) ?? null : null;
  const receiptValue: unknown = (typeof receipt === "string" || typeof receipt === "number" || isRec(receipt)) ? receipt : null;
  const designToShow: Rec = {
    id: designId,
    designVersionId: designId,
    version: version,
    title: title,
    status: status,
    projectId: projectId,
    tenantId: tenantId,
    planId: planId,
    scopedPlanId: planId,
    source: "PrototypesServerFactory",
    scope: plan.scope === undefined ? null : plan.scope,
    url: url,
    hostReceiptId: receiptIdOf(receipt),
    hostReceipt: receiptValue,
    correlationId: correlationId
  };
  return { designToShow };
}
