export async function executeMarkSharedRegistry(input: Record<string, unknown>, deps: { 'registry-push': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
  function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function text(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined; }
  function badStatus(r: Record<string, unknown> | undefined, f: string, bad: string[]): boolean { if (!r) { return false; } const s = text(r[f]); return s ? bad.indexOf(s.toLowerCase()) >= 0 : false; }
  if (!isRecord(input)) { fail('INVALID_INPUTS', 'input must be an object'); }
  const sharedPlanRaw = input['shared-plan'];
  const planCommitRaw = input['plan-commit'];
  if (sharedPlanRaw === undefined || sharedPlanRaw === null) { fail('INVALID_INPUTS', 'shared-plan must be supplied'); }
  if (planCommitRaw === undefined || planCommitRaw === null) { fail('INVALID_INPUTS', 'plan-commit must be supplied'); }
  let sharedPlan: Record<string, unknown> | undefined;
  let marksRaw: unknown;
  if (Array.isArray(sharedPlanRaw)) { marksRaw = sharedPlanRaw; } else if (isRecord(sharedPlanRaw)) { sharedPlan = sharedPlanRaw; marksRaw = sharedPlan['marks'] ?? sharedPlan['sharedMarks'] ?? sharedPlan['components'] ?? sharedPlan['registryMarks']; } else { fail('INVALID_INPUTS', 'shared-plan must be an object or an array of marks'); }
  if (!Array.isArray(marksRaw) || marksRaw.length === 0) { fail('INVALID_INPUTS', 'marks must be a non-empty array'); }
  const marks = marksRaw as unknown[];
  for (const mark of marks) { const okMark = typeof mark === 'string' ? mark.trim().length > 0 : isRecord(mark) ? Object.keys(mark).length > 0 : false; if (!okMark) { fail('INVALID_INPUTS', 'each mark must be non-empty'); } }
  let commit: string | undefined; let commitRef: string | undefined; let commitRemote: string | undefined;
  if (typeof planCommitRaw === 'string') { commit = text(planCommitRaw); } else if (isRecord(planCommitRaw)) { commit = text(planCommitRaw['commit']) || text(planCommitRaw['hash']) || text(planCommitRaw['sha']); commitRef = text(planCommitRaw['ref']); commitRemote = text(planCommitRaw['remote']); } else { fail('INVALID_INPUTS', 'plan-commit must be a string or an object'); }
  if (!commit && !commitRef) { fail('INVALID_INPUTS', 'plan-commit must include a commit'); }
  const design = sharedPlan && isRecord(sharedPlan['design']) ? (sharedPlan['design'] as Record<string, unknown>) : undefined;
  const approval = sharedPlan && isRecord(sharedPlan['approval']) ? (sharedPlan['approval'] as Record<string, unknown>) : undefined;
  const validation = sharedPlan && isRecord(sharedPlan['validation']) ? (sharedPlan['validation'] as Record<string, unknown>) : undefined;
  const budget = sharedPlan && isRecord(sharedPlan['budget']) ? (sharedPlan['budget'] as Record<string, unknown>) : undefined;
  if (sharedPlan) {
    if (sharedPlan['designApproved'] === false || sharedPlan['isDesignApproved'] === false || sharedPlan['approved'] === false || (design && design['approved'] === false) || (approval && approval['approved'] === false) || badStatus(sharedPlan, 'status', ['rejected', 'denied', 'not_approved', 'not-approved']) || badStatus(sharedPlan, 'designStatus', ['rejected', 'denied', 'not_approved', 'not-approved']) || badStatus(design, 'status', ['rejected', 'denied', 'not_approved', 'not-approved']) || badStatus(approval, 'status', ['rejected', 'denied', 'not_approved', 'not-approved'])) { fail('DESIGN_NOT_APPROVED', 'design must be approved first'); }
    if (sharedPlan['validationPassed'] === false || sharedPlan['isValid'] === false || sharedPlan['valid'] === false || (validation && (validation['passed'] === false || validation['valid'] === false)) || badStatus(validation, 'status', ['failed', 'invalid', 'error']) || badStatus(sharedPlan, 'validationStatus', ['failed', 'invalid', 'error']) || (Array.isArray(sharedPlan['validationErrors']) && (sharedPlan['validationErrors'] as unknown[]).length > 0)) { fail('VALIDATION_FAILED', 'shared plan validation must pass first'); }
    if (sharedPlan['budgetCapReached'] === true || sharedPlan['budgetCapExceeded'] === true || sharedPlan['budgetExceeded'] === true || (budget && (budget['capReached'] === true || budget['exceeded'] === true || budget['budgetCapReached'] === true))) { fail('BUDGET_CAP_REACHED', 'budget cap has been reached'); }
  }
  let ref: string | undefined;
  if (sharedPlan) { ref = text(sharedPlan['ref']) || text(sharedPlan['registryRef']) || text(sharedPlan['registryBranch']); const branch = text(sharedPlan['branch']) || text(sharedPlan['registryBranchName']); if (!ref && branch) { ref = branch.indexOf('refs/') === 0 ? branch : 'refs/heads/' + branch; } }
  if (!ref) { ref = commitRef; }
  const remote = (sharedPlan ? text(sharedPlan['remote']) || text(sharedPlan['registryRemote']) : undefined) || commitRemote;
  if (!ref) { ref = 'refs/heads/planfactory/registry'; }
  const request: Record<string, unknown> = { ref: ref };
  if (remote) { request['remote'] = remote; }
  let reply: Record<string, unknown>;
  try {
    reply = await deps['registry-push']('push', request);
  } catch (err) {
    let code = 'LOCAL_WRITE_FAILED';
    let message = 'registry push failed';
    if (err instanceof Error && err.message) { message = err.message; }
    if (isRecord(err) && typeof err['code'] === 'string' && ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'].indexOf(err['code'] as string) >= 0) { code = err['code'] as string; }
    fail(code, message);
  }
  if (!isRecord(reply) || reply['ok'] !== true) { fail('LOCAL_WRITE_FAILED', 'registry push did not succeed'); }
  const replyRef = text(reply['ref']) || ref;
  return { 'registry-marks': { ref: replyRef, commit: commit || commitRef || '', marks: marks.map((m) => (isRecord(m) ? { ...m } : m)) } };
}