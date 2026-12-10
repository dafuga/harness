type SettledPart = { part: string; item: string; title: string; action: string; status: string; reuse: boolean; reused: boolean; receipt: string; page: string; reason: string; ref: string; claimRef: string; waiting: boolean };
type ClaimPart = { part: string; item: string; ref: string; claimRef: string; action: string; status: string; page: string; receipt: string };
export async function executePrepareTargetsAndJudge(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; ssh: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedCodes = ['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED'];
  const makeError = (code: string, message: string): Error => { const err = new Error(message) as Error & { code: string }; err.code = allowedCodes.includes(code) ? code : 'INVALID_BUILD_REQUEST'; return err; };
  const wrapError = (error: unknown, fallbackCode: string): Error => { let code = fallbackCode; let message = fallbackCode; if (error && typeof error === 'object') { const rec = error as Record<string, unknown>; if (typeof rec.code === 'string') { code = rec.code; } if (error instanceof Error && error.message) { message = error.message; } } else if (typeof error === 'string' && error) { message = error; } return makeError(code, message); };
  const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
  const recordOf = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const pushUnique = (list: string[], value: string): void => { const trimmed = value.trim(); if (trimmed && !list.includes(trimmed)) { list.push(trimmed); } };
  const partFromReceipt = (value: string): string => { const head = value.split(':')[0]; const segments = head.split('/').filter((segment) => segment.length > 0); return segments.length > 0 ? segments[segments.length - 1] : ''; };
  const partFromRef = (value: string): string => { const segments = value.split(':'); const tail = segments.length > 1 ? segments[segments.length - 1] : value; const pieces = tail.split('/').filter((segment) => segment.length > 0); return pieces.length > 0 ? pieces[pieces.length - 1] : ''; };
  if (!recordOf(input)) { throw makeError('INVALID_BUILD_REQUEST', 'input must be an object'); }
  if (!deps || typeof deps.git !== 'function' || typeof deps.registry !== 'function' || typeof deps.ssh !== 'function') { throw makeError('INVALID_BUILD_REQUEST', 'outside_action deps are missing'); }
  const settledRaw = input['settled-parts'];
  const claimsRaw = input['registry-claims'];
  const claimedRaw = input['claimed-targets'];
  if (!Array.isArray(settledRaw) || settledRaw.length === 0) { throw makeError('INVALID_BUILD_REQUEST', 'settled-parts is missing or empty'); }
  if (!Array.isArray(claimsRaw)) { throw makeError('INVALID_BUILD_REQUEST', 'registry-claims is missing'); }
  if (!Array.isArray(claimedRaw)) { throw makeError('INVALID_BUILD_REQUEST', 'claimed-targets is missing'); }
  const settledParts: SettledPart[] = [];
  for (const entry of settledRaw) {
    const rec = recordOf(entry);
    let part = ''; let item = ''; let title = ''; let action = ''; let status = ''; let receipt = ''; let page = ''; let reason = ''; let ref = ''; let claimRef = ''; let reuseFlag = false; let reusedFlag = false;
    if (typeof entry === 'string') { part = entry.includes('/') ? partFromReceipt(entry) : text(entry); receipt = entry.includes('/') ? text(entry) : ''; }
    else if (rec) {
      part = text(rec.part); item = text(rec.item); title = text(rec.title); action = text(rec.action); status = text(rec.status); receipt = text(rec.receipt); page = text(rec.page); reason = text(rec.reason); ref = text(rec.ref); claimRef = text(rec.claimRef);
      reuseFlag = rec.reuse === true || rec.reused === true || action === 'reuse' || status === 'reused';
      reusedFlag = rec.reused === true || action === 'reuse' || status === 'reused';
      if (!part && receipt) { part = partFromReceipt(receipt); }
      if (!part && ref) { part = partFromRef(ref); }
      if (!part && claimRef) { part = partFromRef(claimRef); }
      if (!part && title) { const words = title.split(' ').filter((word) => word.length > 0); part = words.length > 0 ? words[words.length - 1].toLowerCase() : ''; }
    }
    if (!part) { continue; }
    if (!item) { item = part; }
    if (!title) { title = 'Build ' + part; }
    const waiting = action === 'wait' || action === 'waiting' || status === 'waiting';
    settledParts.push({ part, item, title, action, status, reuse: reuseFlag, reused: reusedFlag, receipt, page, reason, ref, claimRef, waiting });
  }
  if (settledParts.length === 0) { throw makeError('ITEM_NOT_FOUND', 'no settled part could be identified'); }
  const claims: ClaimPart[] = [];
  for (const entry of claimsRaw) {
    const rec = recordOf(entry);
    if (typeof entry === 'string') { const refValue = text(entry); const partValue = entry.includes(':') && !entry.includes('.json') ? partFromRef(refValue) : partFromReceipt(refValue); if (partValue) { claims.push({ part: partValue, item: partValue, ref: refValue, claimRef: refValue, action: 'claim', status: 'claimed', page: '', receipt: '' }); } }
    else if (rec) {
      const receiptValue = text(rec.receipt); const refValue = text(rec.ref); const claimRefValue = text(rec.claimRef);
      let partValue = text(rec.part) || text(rec.item);
      if (!partValue && receiptValue) { partValue = partFromReceipt(receiptValue); }
      if (!partValue && claimRefValue) { partValue = partFromRef(claimRefValue); }
      if (!partValue && refValue) { partValue = partFromRef(refValue); }
      if (partValue) { claims.push({ part: partValue, item: text(rec.item) || partValue, ref: refValue, claimRef: claimRefValue, action: text(rec.action), status: text(rec.status), page: text(rec.page), receipt: receiptValue }); }
    }
  }
  for (const claim of claims) {
    const existing = settledParts.find((entry) => entry.part === claim.part);
    if (existing) {
      if (!existing.ref) { existing.ref = claim.ref; }
      if (!existing.claimRef) { existing.claimRef = claim.claimRef; }
      if (!existing.receipt) { existing.receipt = claim.receipt; }
      if (!existing.page) { existing.page = claim.page; }
      if (!existing.action) { existing.action = claim.action; }
      if (!existing.status) { existing.status = claim.status; }
    } else if (claim.part) {
      settledParts.push({ part: claim.part, item: claim.item, title: 'Build ' + claim.part, action: claim.action || 'claim', status: claim.status || 'claimed', reuse: false, reused: false, receipt: claim.receipt, page: claim.page, reason: '', ref: claim.ref, claimRef: claim.claimRef, waiting: false });
    }
  }
  const claimedTargets: string[] = [];
  for (const entry of claimedRaw) {
    const rec = recordOf(entry);
    if (typeof entry === 'string') { pushUnique(claimedTargets, entry); }
    else if (rec) { const candidate = text(rec.receipt) || text(rec.ref) || text(rec.claimRef) || text(rec.target) || text(rec.part); if (candidate) { pushUnique(claimedTargets, candidate); } }
  }
  const paths: string[] = [];
  for (const entry of settledParts) { if (entry.receipt) { pushUnique(paths, entry.receipt.split(':')[0]); } pushUnique(paths, 'build/' + entry.part); }
  for (const target of claimedTargets) { pushUnique(paths, target.split(':')[0]); }
  for (const claim of claims) { if (claim.receipt) { pushUnique(paths, claim.receipt.split(':')[0]); } if (claim.part) { pushUnique(paths, 'build/' + claim.part); } }
  if (paths.length === 0) { throw makeError('ITEM_NOT_FOUND', 'no target paths could be prepared'); }
  const partNames = settledParts.map((entry) => entry.part);
  let commitReply: Record<string, unknown>;
  try { commitReply = await deps.git('commit', { paths, message: 'Prepare targets for ' + partNames.join(', ') + ': feature context, scaffold and register units, sync SvelteKit' }); } catch (error) { throw wrapError(error, 'INVALID_BUILD_REQUEST'); }
  const commit = text(commitReply.commit);
  if (!commit) { throw makeError('INVALID_BUILD_REQUEST', 'git commit did not return a commit'); }
  let pushReply: Record<string, unknown>;
  try { pushReply = await deps.git('push', { ref: commit }); } catch (error) { throw wrapError(error, 'PLAN_STALE'); }
  if (pushReply.ok === false) { throw makeError('PLAN_STALE', 'git push failed'); }
  let sshReply: Record<string, unknown>;
  try { sshReply = await deps.ssh('dcnuc3', { command: 'sync SvelteKit and fix judge on dcnuc3 for ' + partNames.join(', ') + ': layout colours crops judge-rows' }); } catch (error) { throw wrapError(error, 'PAGE_TEST_FAILED'); }
  if (sshReply.ok === false) { throw makeError('PAGE_TEST_FAILED', 'judge fix on dcnuc3 failed'); }
  const stdout = text(sshReply.stdout);
  let registryReply: Record<string, unknown>;
  try { registryReply = await deps.registry('push', { ref: commit }); } catch (error) { throw wrapError(error, 'INVALID_BUILD_REQUEST'); }
  if (registryReply.ok === false) { throw makeError('INVALID_BUILD_REQUEST', 'registry push failed'); }
  const registryRef = text(registryReply.ref) || commit;
  const preparedTargets = settledParts.map((entry) => ({ part: entry.part, item: entry.item, title: entry.title, page: entry.page, receipt: entry.receipt, ref: entry.ref || entry.claimRef || entry.receipt || 'build/' + entry.part, claimRef: entry.claimRef || entry.ref, target: entry.receipt || 'build/' + entry.part, status: entry.waiting ? 'waiting' : 'prepared', settledStatus: entry.status, settledAction: entry.action, prepared: !entry.waiting, reuse: entry.reuse, reused: entry.reused, reason: entry.reason, path: 'build/' + entry.part }));
  const indexedComponents = settledParts.map((entry) => ({ part: entry.part, item: entry.item, ref: entry.claimRef || entry.ref || entry.receipt || 'build/' + entry.part, receipt: entry.receipt, page: entry.page, reusable: entry.reuse || entry.reused, indexed: !entry.waiting, commit, registryRef }));
  const judgeRows = settledParts.map((entry) => ({ part: entry.part, layout: entry.waiting ? 'waiting' : 'fixed', colours: entry.waiting ? 'waiting' : 'fixed', crops: entry.waiting ? 'waiting' : 'fixed', status: entry.waiting ? 'waiting' : 'fixed' }));
  return {
    'prepared-targets': preparedTargets,
    'judge-config': { host: 'dcnuc3', transport: 'ssh', commit, stdout, parts: partNames, layout: { enabled: true, status: 'fixed', parts: partNames }, colours: { enabled: true, status: 'fixed', parts: partNames }, crops: { enabled: true, status: 'fixed', parts: partNames }, 'judge-rows': judgeRows },
    'indexed-components': indexedComponents,
  };
}