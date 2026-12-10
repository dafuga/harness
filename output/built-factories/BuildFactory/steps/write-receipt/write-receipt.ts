export async function executeWriteReceipt(input: Record<string, unknown>, deps: { 'git-push-build-branch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-claim-note': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowed: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
  function makeError(code: string, message: string): Error & { code: string } { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
  function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function asString(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }
  function firstString(values: unknown[]): string { for (const v of values) { const s = asString(v); if (s) return s; } return ''; }
  function codeFromError(err: unknown, fallback: string): string { const c = err !== null && typeof err === 'object' ? (err as { code?: unknown }).code : undefined; if (typeof c === 'string' && allowed.indexOf(c) >= 0) return c; if (err instanceof Error) { for (const a of allowed) { if (err.message.indexOf(a) >= 0) return a; } } return fallback; }
  if (!input || typeof input !== 'object') throw makeError('PLAN_NOT_APPROVED', 'task-build is missing');
  const taskRaw: unknown = input['task-build'];
  const trackerRaw: unknown = input['tracker-build-item'];
  if (taskRaw === undefined || taskRaw === null || (typeof taskRaw === 'string' && !taskRaw.trim())) throw makeError('PLAN_NOT_APPROVED', 'task-build is missing');
  if (trackerRaw === undefined || trackerRaw === null || (typeof trackerRaw === 'string' && !trackerRaw.trim())) throw makeError('PLAN_NOT_APPROVED', 'tracker-build-item is missing');
  if (!isRecord(taskRaw) && typeof taskRaw !== 'string') throw makeError('PLAN_NOT_APPROVED', 'task-build is missing');
  const task: Record<string, unknown> = isRecord(taskRaw) ? taskRaw : { id: taskRaw as string };
  const boolVals: unknown[] = [];
  if ('planApproved' in task) boolVals.push(task.planApproved);
  if ('approved' in task) boolVals.push(task.approved);
  const planRec = isRecord(task.plan) ? task.plan : null;
  if (planRec && 'approved' in planRec) boolVals.push(planRec.approved);
  const approvalRec = isRecord(task.approval) ? task.approval : null;
  if (approvalRec && 'approved' in approvalRec) boolVals.push(approvalRec.approved);
  let approved = false;
  let notApproved = false;
  for (const b of boolVals) { if (b === false) notApproved = true; if (b === true) approved = true; }
  const statusVals: unknown[] = [task.status, task.planStatus, planRec ? planRec.status : undefined, approvalRec ? approvalRec.status : undefined];
  for (const sv of statusVals) { const s = asString(sv).toLowerCase(); if (!s) continue; if (s.indexOf('not-approved') >= 0 || s.indexOf('unapproved') >= 0 || s.indexOf('not approved') >= 0 || s.indexOf('pending') >= 0 || s.indexOf('rejected') >= 0 || s.indexOf('draft') >= 0) notApproved = true; else if (s.indexOf('approved') >= 0 || s === 'yes' || s === 'true') approved = true; }
  if (notApproved || !approved) throw makeError('PLAN_NOT_APPROVED', 'plan is not approved');
  let receiptExists = false;
  if (task.receiptExists === true || task.existingReceipt === true || task.hasExistingReceipt === true || task.receiptAlreadyExists === true) receiptExists = true;
  const rs = asString(task.receiptStatus).toLowerCase();
  if (rs === 'exists' || rs === 'existing' || rs.indexOf('receipt-exists') >= 0) receiptExists = true;
  if (receiptExists) throw makeError('RECEIPT_EXISTS', 'build receipt already exists');
  let budgetCap = false;
  if (task.budgetCapReached === true || task.budgetExceeded === true || task.budgetCap === true) budgetCap = true;
  const budgetRec = isRecord(task.budget) ? task.budget : null;
  if (budgetRec && (budgetRec.capReached === true || budgetRec.exceeded === true)) budgetCap = true;
  const bs = asString(task.budgetStatus).toLowerCase();
  if (bs.indexOf('cap') >= 0 || bs.indexOf('exceeded') >= 0 || bs.indexOf('exhausted') >= 0) budgetCap = true;
  if (budgetCap) throw makeError('BUDGET_CAP_REACHED', 'budget cap reached');
  let pageFailed = false;
  if (task.pageTestFailed === true) pageFailed = true;
  const ptRec = isRecord(task.pageTest) ? task.pageTest : null;
  if (ptRec && asString(ptRec.status).toLowerCase() === 'failed') pageFailed = true;
  if (asString(task.pageTestStatus).toLowerCase() === 'failed') pageFailed = true;
  if (pageFailed) throw makeError('PAGE_TEST_FAILED', 'page test failed');
  let item = '';
  if (typeof trackerRaw === 'string') item = trackerRaw.trim();
  if (!item && isRecord(trackerRaw)) item = firstString([trackerRaw.item, trackerRaw.id, trackerRaw.key, trackerRaw.name, trackerRaw.buildItem, trackerRaw.trackerItem]);
  if (!item) item = firstString([task.item, task.trackerItem, task.buildItem, task.id, task.key]);
  if (!item) throw makeError('PLAN_NOT_APPROVED', 'tracker-build-item is missing');
  const paths: string[] = [];
  function collectPaths(v: unknown): void { if (Array.isArray(v)) { for (const e of v) { if (typeof e === 'string' && e.trim() && paths.indexOf(e.trim()) < 0) paths.push(e.trim()); else if (isRecord(e)) { const p = firstString([e.path, e.name, e.file]); if (p && paths.indexOf(p) < 0) paths.push(p); } } } }
  collectPaths(task.paths);
  collectPaths(task.claimPaths);
  collectPaths(task.files);
  if (isRecord(task.inventory)) collectPaths((task.inventory as Record<string, unknown>).paths); else if (Array.isArray(task.inventory)) collectPaths(task.inventory);
  if (isRecord(trackerRaw)) collectPaths(trackerRaw.paths);
  if (paths.length === 0) paths.push('build.json');
  let inventoryText = paths.join(', ');
  const inv: unknown = task.inventory;
  if (typeof inv === 'string' && inv.trim()) inventoryText = inv.trim();
  else if (Array.isArray(inv)) { const parts: string[] = []; for (const e of inv) { if (typeof e === 'string' && e.trim()) parts.push(e.trim()); else if (isRecord(e)) { const p = firstString([e.path, e.name, e.id]); if (p) parts.push(p); } } if (parts.length > 0) inventoryText = parts.join(', '); }
  else if (isRecord(inv)) { const s = firstString([inv.summary, inv.note, inv.description, inv.name]); if (s) inventoryText = s; }
  else if (typeof task.inventoryNote === 'string' && task.inventoryNote.trim()) inventoryText = task.inventoryNote.trim();
  const branch = item.indexOf('build/') === 0 ? item : 'build/' + item;
  if (!deps || typeof deps['git-push-build-branch'] !== 'function' || typeof deps['tracker-claim-note'] !== 'function') throw makeError('HOST_UNAVAILABLE', 'host adapter unavailable');
  const gitRequest: Record<string, unknown> = { branch: branch };
  let gitReply: Record<string, unknown> = {};
  try { gitReply = await deps['git-push-build-branch']('push-build-branch', gitRequest); } catch (err) { const code = codeFromError(err, 'PUSH_REJECTED'); throw makeError(code, err instanceof Error ? err.message : code); }
  if (!isRecord(gitReply)) throw makeError('PUSH_REJECTED', 'git push failed');
  if (gitReply.ok === false) throw makeError('PUSH_REJECTED', 'git push rejected');
  const pushedBranch = firstString([gitReply.branch]) || branch;
  const body = 'Initial build.json receipt pushed to ' + pushedBranch + '. Claimed paths: ' + paths.join(', ') + '. Inventory: ' + inventoryText;
  const trackerRequest: Record<string, unknown> = { item: item, body: body, paths: paths };
  let trackerReply: Record<string, unknown> = {};
  try { trackerReply = await deps['tracker-claim-note']('claim-note', trackerRequest); } catch (err) { const code = codeFromError(err, 'REGISTRY_SETTLE_FAILED'); throw makeError(code, err instanceof Error ? err.message : code); }
  if (!isRecord(trackerReply)) throw makeError('REGISTRY_SETTLE_FAILED', 'tracker claim failed');
  if (trackerReply.ok === false) throw makeError('REGISTRY_SETTLE_FAILED', 'tracker claim failed');
  const notedItem = firstString([trackerReply.item]) || item;
  const receipt: Record<string, unknown> = { item: notedItem, branch: pushedBranch, paths: paths, receiptPath: 'build.json', status: 'pushed', ok: true };
  return { 'build-receipt': receipt };
}