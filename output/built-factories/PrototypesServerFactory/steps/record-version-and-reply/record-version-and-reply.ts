type Rec = Record<string, unknown>;

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function pick(r: Rec, keys: string[]): string | undefined {
  for (const k of keys) {
    const s = str(r[k]);
    if (s) return s;
  }
  return undefined;
}

function nested(r: Rec, keys: string[]): Rec | undefined {
  for (const k of keys) {
    const v = r[k];
    if (isRec(v)) return v;
  }
  return undefined;
}

function innerRec(r: Rec): Rec | undefined {
  const inner = nested(r, ['receipt', 'data', 'result', 'record']);
  if (inner) return inner;
  return nested(r, ['comment', 'reply']);
}

function receiptCorrelation(r: Rec): string | undefined {
  const direct = pick(r, ['correlationId', 'authorizationCorrelationId']);
  if (direct) return direct;
  const inner = innerRec(r);
  return inner ? pick(inner, ['correlationId', 'authorizationCorrelationId']) : undefined;
}

function receiptPlan(r: Rec): string | undefined {
  const direct = pick(r, ['planId']);
  if (direct) return direct;
  const plan = nested(r, ['plan']);
  if (plan) {
    const pid = pick(plan, ['id', 'planId']);
    if (pid) return pid;
  }
  const inner = innerRec(r);
  if (inner) {
    const innerPlan = nested(inner, ['plan']);
    if (innerPlan) {
      const pid2 = pick(innerPlan, ['id', 'planId']);
      if (pid2) return pid2;
    }
    return pick(inner, ['planId']);
  }
  return undefined;
}

function checkReceipt(r: Rec, label: string, correlationId: string, planId: string, commentContext: boolean): void {
  const corr = receiptCorrelation(r);
  if (corr && corr !== correlationId) fail('HOST_RECEIPT_MISMATCH', label + ' correlationId mismatch');
  const rp = receiptPlan(r);
  if (rp && rp !== planId) fail('HOST_RECEIPT_MISMATCH', label + ' planId mismatch');
  if (r.ok === false || r.success === false) fail(commentContext ? 'INVALID_COMMENT' : 'HOST_RECEIPT_MISMATCH', label + ' reports failure');
  const st = pick(r, ['status', 'state']);
  if (st) {
    const low = st.toLowerCase();
    if (low === 'scope-denied' || low === 'denied' || low === 'forbidden') fail('SCOPE_DENIED', label + ' denied');
    if (low === 'invalid' || low === 'invalid-comment') fail(commentContext ? 'INVALID_COMMENT' : 'HOST_RECEIPT_MISMATCH', label + ' invalid');
    if (low === 'failed' || low === 'error' || low === 'rejected') fail(commentContext ? 'INVALID_COMMENT' : 'HOST_RECEIPT_MISMATCH', label + ' failed');
  }
}

function normalizeComment(comment: Rec, receipt: Rec, planId: string, correlationId: string): Rec {
  const bodyKeys = ['body', 'text', 'content'];
  const hasBody = bodyKeys.some((k) => k in comment || k in receipt);
  const body = pick(comment, bodyKeys) || pick(receipt, bodyKeys);
  if (hasBody && !body) fail('INVALID_COMMENT', 'comment body is empty');
  const id = pick(comment, ['commentId', 'id']) || pick(receipt, ['commentId', 'id']) || 'comment-recorded';
  const parentId = pick(comment, ['parentId', 'replyToId', 'replyTo', 'parentCommentId']) || pick(receipt, ['parentId', 'replyToId', 'replyTo', 'parentCommentId']);
  const endpoint = pick(receipt, ['endpoint', 'path', 'url']) || pick(comment, ['endpoint', 'path', 'url']) || (parentId ? '/api/prototypes/' + planId + '/comments/' + parentId + '/reply' : '/api/prototypes/' + planId + '/comments');
  const partId = pick(comment, ['partId']) || pick(receipt, ['partId']);
  const status = pick(comment, ['status']) || pick(receipt, ['status']) || 'recorded';
  const author = pick(comment, ['author', 'authorId']) || pick(receipt, ['author', 'authorId']);
  const out: Rec = { id: id, commentId: id, planId: planId, status: status, endpoint: endpoint, correlationId: correlationId };
  if (partId) out.partId = partId;
  if (parentId) out.parentId = parentId;
  if (body) out.body = body;
  if (author) out.author = author;
  return out;
}

export async function executeRecordVersionAndReply(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('HOST_RECEIPT_MISMATCH', 'input is missing');
  const correlationId = str(input.correlationId);
  if (!correlationId) fail('HOST_RECEIPT_MISMATCH', 'correlationId is missing');
  const agentIntentRaw: unknown = input.agentIntent;
  if (!isRec(agentIntentRaw)) fail('SCOPE_DENIED', 'agentIntent is missing');
  const agentIntent: Rec = agentIntentRaw;
  const agentLaunchRaw: unknown = input.agentLaunchReceipt;
  if (!isRec(agentLaunchRaw)) fail('HOST_RECEIPT_MISMATCH', 'agentLaunchReceipt is missing');
  const designWriteRaw: unknown = input.designWriteReceipt;
  if (!isRec(designWriteRaw)) fail('HOST_RECEIPT_MISMATCH', 'designWriteReceipt is missing');
  const commentWriteRaw: unknown = input.commentWriteReceipt;
  if (!isRec(commentWriteRaw) && !Array.isArray(commentWriteRaw)) fail('INVALID_COMMENT', 'commentWriteReceipt is missing');
  const changedRawUnknown: unknown = input.changedParts;
  if (!Array.isArray(changedRawUnknown)) fail('HOST_RECEIPT_MISMATCH', 'changedParts is missing');
  const changedRaw: unknown[] = changedRawUnknown;
  const intentCorr = pick(agentIntent, ['correlationId', 'authorizationCorrelationId']);
  if (intentCorr && intentCorr !== correlationId) fail('SCOPE_DENIED', 'agentIntent correlation mismatch');
  if (agentIntent.launch === false || agentIntent.emitted === false) fail('SCOPE_DENIED', 'agentIntent not emitted');
  const planRec = nested(agentIntent, ['plan']);
  const intentPlanDirect = pick(agentIntent, ['planId']);
  const planObjId = planRec ? pick(planRec, ['id', 'planId']) : undefined;
  if (intentPlanDirect && planObjId && intentPlanDirect !== planObjId) fail('PLAN_NOT_FOUND', 'agentIntent plan mismatch');
  let planId: string | undefined = intentPlanDirect || planObjId;
  if (!planId) {
    for (const p of changedRaw) {
      if (isRec(p)) {
        planId = pick(p, ['planId']);
        if (planId) break;
      }
    }
  }
  if (!planId) planId = receiptPlan(agentLaunchRaw);
  if (!planId) planId = receiptPlan(designWriteRaw);
  if (!planId && isRec(commentWriteRaw)) planId = receiptPlan(commentWriteRaw);
  if (!planId) fail('PLAN_NOT_FOUND', 'planId is missing');
  const changedParts: unknown[] = [];
  for (const p of changedRaw) {
    if (isRec(p)) {
      const pp = pick(p, ['planId']);
      if (pp && pp !== planId) fail('HOST_RECEIPT_MISMATCH', 'changedParts plan mismatch');
      changedParts.push({ ...p });
    } else {
      changedParts.push(p);
    }
  }
  checkReceipt(agentLaunchRaw, 'agentLaunchReceipt', correlationId, planId, false);
  checkReceipt(designWriteRaw, 'designWriteReceipt', correlationId, planId, false);
  if (isRec(commentWriteRaw)) checkReceipt(commentWriteRaw, 'commentWriteReceipt', correlationId, planId, true);
  const designVersionFromReceipt = pick(designWriteRaw, ['designVersionId', 'versionId']);
  if (designVersionFromReceipt) {
    let matched = false;
    for (const p of changedParts) {
      if (isRec(p) && pick(p, ['designVersionId', 'versionId']) === designVersionFromReceipt) matched = true;
    }
    if (!matched && changedParts.length > 0) fail('HOST_RECEIPT_MISMATCH', 'designWriteReceipt version mismatch');
  }
  const comments: Rec[] = [];
  if (Array.isArray(commentWriteRaw)) {
    for (const c of commentWriteRaw) {
      if (!isRec(c)) fail('INVALID_COMMENT', 'commentWriteReceipt entry is invalid');
      comments.push(normalizeComment(c, c, planId, correlationId));
    }
    if (comments.length === 0) fail('INVALID_COMMENT', 'commentWriteReceipt is empty');
  } else if (isRec(commentWriteRaw)) {
    const cr: Rec = commentWriteRaw;
    const innerComment = nested(cr, ['comment', 'reply', 'record', 'result', 'data']) || cr;
    comments.push(normalizeComment(innerComment, cr, planId, correlationId));
  }
  const versionMap = new Map<string, Rec>();
  for (const p of changedParts) {
    if (!isRec(p)) continue;
    const verNum = typeof p.version === 'number' ? p.version : 1;
    const dvId = pick(p, ['designVersionId', 'versionId', 'designId']) || planId + '-v' + String(verNum);
    const existing = versionMap.get(dvId);
    const partId = pick(p, ['partId', 'id']);
    if (!existing) {
      const entry: Rec = { id: dvId, designVersionId: dvId, planId: planId, version: verNum };
      const sha = pick(p, ['sha', 'hash']);
      if (sha) entry.sha = sha;
      const path = pick(p, ['path']);
      if (path) entry.path = path;
      entry.partIds = partId ? [partId] : [];
      versionMap.set(dvId, entry);
    } else {
      const ids = existing.partIds as unknown[];
      if (partId && ids.indexOf(partId) === -1) ids.push(partId);
    }
  }
  const designVersions: Rec[] = [];
  versionMap.forEach((v) => { designVersions.push(v); });
  let status = 'updated';
  const seen: string[] = [];
  const collectStatus = (r: unknown): void => {
    if (isRec(r)) {
      const s = pick(r, ['status', 'state']);
      if (s) seen.push(s);
    }
  };
  collectStatus(agentLaunchRaw);
  collectStatus(designWriteRaw);
  if (isRec(commentWriteRaw)) collectStatus(commentWriteRaw);
  for (const s of seen) {
    if (s === 'waiting-for-agent' || s === 'updated') { status = s; break; }
  }
  return { designVersions: designVersions, comments: comments, changedParts: changedParts, status: status };
}