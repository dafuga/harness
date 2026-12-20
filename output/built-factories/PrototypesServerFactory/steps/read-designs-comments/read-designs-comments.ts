export async function executeReadDesignsComments(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  type Rec = Record<string, unknown>;
  const fail = (code: string, message: string): Error => { const e = new Error(message) as Error & { code: string }; e.code = code; return e; };
  const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
  const str = (v: unknown): string | undefined => typeof v === 'string' && v.length > 0 ? v : undefined;
  const planIdOf = (holder: Rec): string | undefined => { const p = holder.plan; return isRec(p) ? str(p.id) : undefined; };
  const findString = (node: unknown, keys: string[], depth: number): string | undefined => { if (depth > 6 || !isRec(node)) return undefined; for (const k of keys) { const hit = str(node[k]); if (hit) return hit; } for (const v of Object.values(node)) { if (isRec(v)) { const hit = findString(v, keys, depth + 1); if (hit) return hit; } } return undefined; };
  const findArray = (node: unknown, keys: string[], depth: number): unknown[] | undefined => { if (depth > 6) return undefined; if (Array.isArray(node)) return node; if (!isRec(node)) return undefined; for (const k of keys) { const hit = node[k]; if (Array.isArray(hit)) return hit; } for (const v of Object.values(node)) { if (isRec(v)) { const hit = findArray(v, keys, depth + 1); if (hit) return hit; } } return undefined; };
  const authRaw = input ? input.authorizedRequest : undefined;
  if (!isRec(authRaw)) throw fail('SCOPE_DENIED', 'Missing authorizedRequest.');
  const auth = authRaw;
  const planId = str(auth.planId) ?? planIdOf(auth);
  if (!planId) throw fail('PLAN_NOT_FOUND', 'Authorized request has no planId.');
  const actorHolder: Rec | undefined = isRec(auth.actor) ? auth.actor : undefined;
  const actorAccount = str(auth.actorAccount) ?? str(auth.actor) ?? (actorHolder ? str(actorHolder.account) : undefined) ?? str(auth.account);
  const operation = str(auth.operation) ?? str(auth.operationType) ?? 'read';
  if (!operation.includes('read')) throw fail('SCOPE_DENIED', 'Operation is not a read.');
  if (auth.authorized === false) throw fail('SCOPE_DENIED', 'Request is not authorized.');
  const scopeCheck = str(auth.scopeCheck);
  if (scopeCheck && !['passed', 'pass', 'ok', 'allowed', 'authorized'].includes(scopeCheck.toLowerCase())) throw fail('SCOPE_DENIED', 'Scope check did not pass.');
  const scope: Rec | undefined = isRec(auth.authorizedScope) ? auth.authorizedScope : undefined;
  if (scope) {
    const accounts = scope.accounts;
    if (Array.isArray(accounts) && (!actorAccount || !accounts.includes(actorAccount))) throw fail('SCOPE_DENIED', 'Actor is outside authorized accounts.');
    const planIds = scope.planIds;
    if (Array.isArray(planIds) && !planIds.includes(planId)) throw fail('SCOPE_DENIED', 'Plan is outside authorized scope.');
    const operations = scope.operations;
    if (Array.isArray(operations) && !operations.includes(operation)) throw fail('SCOPE_DENIED', 'Operation is outside authorized scope.');
  } else if (auth.authorized !== true) {
    throw fail('SCOPE_DENIED', 'Authorized scope is missing.');
  }
  const checkReceipt = (receipt: unknown, label: string): void => { if (receipt === undefined || receipt === null) throw fail('HOST_RECEIPT_MISMATCH', 'Missing ' + label + '.'); if (Array.isArray(receipt)) return; if (!isRec(receipt)) throw fail('HOST_RECEIPT_MISMATCH', label + ' is not an object.'); if (receipt.ok === false || receipt.success === false || receipt.error) throw fail('HOST_RECEIPT_MISMATCH', label + ' reported failure.'); const receiptPlan = findString(receipt, ['planId'], 0) ?? planIdOf(receipt); if (receiptPlan && receiptPlan !== planId) throw fail('HOST_RECEIPT_MISMATCH', label + ' planId does not match authorized plan.'); const authCorr = str(auth.correlationId); const receiptCorr = findString(receipt, ['correlationId'], 0); if (authCorr && receiptCorr && receiptCorr !== authCorr) throw fail('HOST_RECEIPT_MISMATCH', label + ' correlationId does not match.'); const receiptActorHolder: Rec | undefined = isRec(receipt.actor) ? receipt.actor : undefined; const receiptActor = str(receipt.actorAccount) ?? (receiptActorHolder ? str(receiptActorHolder.account) : undefined) ?? str(receipt.account); if (actorAccount && receiptActor && receiptActor !== actorAccount) throw fail('HOST_RECEIPT_MISMATCH', label + ' actor does not match.'); const receiptOp = str(receipt.operation) ?? str(receipt.operationType); if (receiptOp && !receiptOp.includes('read')) throw fail('HOST_RECEIPT_MISMATCH', label + ' operation does not match.'); };
  const designReceipt = input.designReadReceipt;
  const commentReceipt = input.commentReadReceipt;
  checkReceipt(designReceipt, 'designReadReceipt');
  checkReceipt(commentReceipt, 'commentReadReceipt');
  const designListRaw = Array.isArray(designReceipt) ? designReceipt : (findArray(designReceipt, ['existingDesignVersions', 'designVersions', 'designs', 'versions', 'items'], 0) ?? (isRec(designReceipt) && isRec(designReceipt.design) ? [designReceipt.design] : undefined) ?? (isRec(designReceipt) && isRec(designReceipt.designVersion) ? [designReceipt.designVersion] : undefined));
  if (!designListRaw) throw fail('HOST_RECEIPT_MISMATCH', 'designReadReceipt has no design versions.');
  const commentListRaw = Array.isArray(commentReceipt) ? commentReceipt : (findArray(commentReceipt, ['existingComments', 'comments', 'items'], 0) ?? (isRec(commentReceipt) && isRec(commentReceipt.comment) ? [commentReceipt.comment] : undefined));
  if (!commentListRaw) throw fail('HOST_RECEIPT_MISMATCH', 'commentReadReceipt has no comments.');
  const existingDesignVersions: unknown[] = [];
  for (const entry of designListRaw) { if (!isRec(entry)) throw fail('HOST_RECEIPT_MISMATCH', 'Design version entry is not an object.'); const entryPlan = str(entry.planId) ?? planIdOf(entry); if (entryPlan && entryPlan !== planId) throw fail('HOST_RECEIPT_MISMATCH', 'Design version plan does not match.'); existingDesignVersions.push({ ...entry }); }
  const existingComments: unknown[] = [];
  for (const entry of commentListRaw) { if (!isRec(entry)) throw fail('INVALID_COMMENT', 'Comment entry is not an object.'); const text = str(entry.text) ?? str(entry.body) ?? str(entry.content) ?? str(entry.message) ?? str(entry.comment); if (!text) throw fail('INVALID_COMMENT', 'Comment has no text.'); const entryPlan = str(entry.planId) ?? planIdOf(entry); if (entryPlan && entryPlan !== planId) throw fail('INVALID_COMMENT', 'Comment plan does not match.'); existingComments.push({ ...entry }); }
  return { existingDesignVersions, existingComments };
}
