const ALLOWED_CODES: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
function codedError(code: string, message: string): Error & { code: string } { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
function fail(code: string, message: string): never { throw codedError(code, message); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function asText(value: unknown): string { return typeof value === 'string' ? value : ''; }
function asNumber(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function propagate(err: unknown, fallback: string, message: string): never { let code = ''; if (err instanceof Error) { const found = (err as Error & { code?: unknown }).code; if (typeof found === 'string') code = found; } else if (isRecord(err)) { const found = err.code; if (typeof found === 'string') code = found; } if (code && ALLOWED_CODES.indexOf(code) >= 0) { if (err instanceof Error) { (err as Error & { code: string }).code = code; throw err; } fail(code, message); } fail(fallback, message); }
function flagIsFalse(record: Record<string, unknown>): boolean { const keys = ['planApproved', 'plan-approved', 'approved', 'isApproved']; for (let i = 0; i < keys.length; i++) { const v = record[keys[i]]; if (v === false) return true; if (typeof v === 'string') { const low = v.toLowerCase(); if (low === 'false' || low === 'not-approved' || low === 'pending' || low === 'pending-approval' || low === 'rejected' || low === 'unapproved' || low === 'draft') return true; } } const status = asText(record.status).toLowerCase(); return status === 'pending-approval' || status === 'not-approved' || status === 'draft' || status === 'pending'; }
function receiptIsTrue(record: Record<string, unknown>): boolean { const keys = ['receiptExists', 'receipt-exists', 'alreadyRegistered', 'already-registered', 'duplicateReceipt']; for (let i = 0; i < keys.length; i++) { if (record[keys[i]] === true) return true; } const receipt = record.receipt; return isRecord(receipt) && (receipt.exists === true || receipt.duplicate === true); }
function numberFrom(record: Record<string, unknown>, keys: string[]): number | null { for (let i = 0; i < keys.length; i++) { const n = asNumber(record[keys[i]]); if (n !== null) return n; } return null; }
function listFrom(record: Record<string, unknown>, keys: string[]): unknown[] { for (let i = 0; i < keys.length; i++) { const v = record[keys[i]]; if (Array.isArray(v)) return v; } return []; }
export async function executePrepareJudge(input: Record<string, unknown>, deps: { 'git-commit': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('PLAN_NOT_APPROVED', 'Input record is missing');
  const settledRaw = input['settled-parts'];
  const taskRaw = input['task-build'];
  if (settledRaw === undefined || settledRaw === null) fail('REGISTRY_SETTLE_FAILED', 'settled-parts is missing');
  if (taskRaw === undefined || taskRaw === null) fail('PLAN_NOT_APPROVED', 'task-build is missing');
  if (!Array.isArray(settledRaw) && !isRecord(settledRaw)) fail('REGISTRY_SETTLE_FAILED', 'settled-parts must be an object or array');
  if (!isRecord(taskRaw)) fail('PLAN_NOT_APPROVED', 'task-build must be an object');
  const settled: Record<string, unknown> = isRecord(settledRaw) ? settledRaw : { parts: settledRaw };
  const task: Record<string, unknown> = taskRaw;
  const taskPlan = isRecord(task.plan) ? task.plan : null;
  const settledPlan = isRecord(settled.plan) ? settled.plan : null;
  if (flagIsFalse(task) || flagIsFalse(settled) || (taskPlan !== null && flagIsFalse(taskPlan)) || (settledPlan !== null && flagIsFalse(settledPlan))) fail('PLAN_NOT_APPROVED', 'Plan is not approved');
  if (receiptIsTrue(task) || receiptIsTrue(settled)) fail('RECEIPT_EXISTS', 'A registry receipt already exists');
  const capKeys = ['budgetCap', 'budget-cap', 'budgetLimit', 'cap', 'maxBudget'];
  const spentKeys = ['budgetSpent', 'budget-spent', 'amountSpent', 'spent', 'budgetUsed', 'cost'];
  let cap = numberFrom(task, capKeys);
  if (cap === null) cap = numberFrom(settled, capKeys);
  let spent = numberFrom(task, spentKeys);
  if (spent === null) spent = numberFrom(settled, spentKeys);
  if (cap !== null && spent !== null && cap > 0 && spent > cap) fail('BUDGET_CAP_REACHED', 'Budget cap reached');
  const parts: unknown[] = Array.isArray(settledRaw) ? settledRaw : listFrom(settled, ['parts', 'units', 'items', 'settledParts', 'settled-parts', 'components']);
  function partPathFor(id: string): string { for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (isRecord(p)) { const pid = asText(p.id) || asText(p.name); if (pid && pid === id) return asText(p.path) || asText(p.file); } } return ''; }
  const targetsRaw = listFrom(task, ['targetUnits', 'target-units', 'units', 'targets', 'targetParts', 'target-parts', 'unitIds']);
  const targets: { id: string; path: string }[] = [];
  const paths: string[] = [];
  function addTarget(id: string, path: string): void { const finalPath = path || partPathFor(id) || id; if (!finalPath) return; if (paths.indexOf(finalPath) >= 0) return; paths.push(finalPath); targets.push({ id: id || finalPath, path: finalPath }); }
  for (let i = 0; i < targetsRaw.length; i++) { const raw = targetsRaw[i]; if (typeof raw === 'string') addTarget(raw, partPathFor(raw)); else if (isRecord(raw)) { const id = asText(raw.id) || asText(raw.name) || asText(raw.unit) || asText(raw.path); addTarget(id, asText(raw.path) || asText(raw.file) || partPathFor(id)); } }
  if (targets.length === 0) { for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (typeof p === 'string') addTarget(p, partPathFor(p)); else if (isRecord(p)) addTarget(asText(p.id) || asText(p.name) || asText(p.path), asText(p.path) || asText(p.file)); } }
  if (paths.length === 0) fail('REGISTRY_SETTLE_FAILED', 'No target unit paths to register');
  const reusableParts: unknown[] = [];
  for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (isRecord(p) && (p.reusable === true || p.isReusable === true || p.kind === 'reusable' || p.type === 'reusable' || p.status === 'reusable' || p.category === 'reusable')) reusableParts.push(p); }
  if (reusableParts.length === 0) { for (let i = 0; i < parts.length; i++) reusableParts.push(parts[i]); }
  if (reusableParts.length === 0) { for (let i = 0; i < targets.length; i++) reusableParts.push({ id: targets[i].id, path: targets[i].path }); }
  const host = asText(task.host) || asText(task.hostname) || 'dcnuc3';
  const cwd = asText(task.cwd) || asText(task.workingDirectory) || asText(task.workdir);
  let commit = '';
  try { const gitReply = await deps['git-commit']('commit', { paths: paths, message: 'Register target units for judge on ' + host + ': ' + targets.map((t) => t.id).join(', ') }); if (!isRecord(gitReply)) fail('REGISTRY_SETTLE_FAILED', 'git-commit reply is missing'); const found = gitReply.commit; if (typeof found !== 'string' || found.length === 0) fail('REGISTRY_SETTLE_FAILED', 'git-commit reply has no commit'); commit = found; } catch (err) { propagate(err, 'REGISTRY_SETTLE_FAILED', 'Registering target units failed'); }
  const steps: { command: string; code: string; label: string }[] = [{ command: 'npx svelte-kit sync', code: 'HOST_UNAVAILABLE', label: 'sync SvelteKit' }, { command: './scripts/fix-judge.sh --host ' + host + ' --commit ' + commit, code: 'HOST_UNAVAILABLE', label: 'fix judge on dcnuc3' }, { command: './scripts/page-test.sh --host ' + host + ' --commit ' + commit, code: 'PAGE_TEST_FAILED', label: 'page test' }];
  for (let i = 0; i < steps.length; i++) { const step = steps[i]; const request: Record<string, unknown> = { command: step.command }; if (cwd) request.cwd = cwd; let reply: Record<string, unknown> = {}; try { reply = await deps['ssh-dcnuc3']('exec', request); } catch (err) { propagate(err, step.code, 'SSH step failed: ' + step.label); } if (!isRecord(reply) || reply.ok !== true) fail(step.code, 'SSH step failed: ' + step.label); }
  return { 'judge-ready': true, 'reusable-parts': reusableParts };
}