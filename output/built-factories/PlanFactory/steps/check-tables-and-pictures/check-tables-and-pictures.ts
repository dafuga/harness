export async function executeCheckTablesAndPictures(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isRecord(input)) fail('INVALID_INPUTS', 'input must be an object');
  const planTxt = input['plan.txt'];
  const planMd = input['plan.md'];
  const sheetReview = input['sheet-review'];
  if (typeof planTxt !== 'string' || planTxt.trim().length === 0) fail('INVALID_INPUTS', 'plan.txt must be a non-empty string');
  if (typeof planMd !== 'string' || planMd.trim().length === 0) fail('INVALID_INPUTS', 'plan.md must be a non-empty string');
  const sheetOk = (typeof sheetReview === 'string' && sheetReview.trim().length > 0) || (isRecord(sheetReview) && Object.keys(sheetReview).length > 0);
  if (!sheetOk) fail('INVALID_INPUTS', 'sheet-review must be present');
  const notApprovedWords = ['not-approved', 'not_approved', 'notapproved', 'design_not_approved', 'rejected', 'refused', 'denied'];
  const reviewTextNotApproved = (text: unknown): boolean => {
    if (typeof text !== 'string') return false;
    const lower = text.trim().toLowerCase();
    if (lower === 'not approved') return true;
    if (lower.includes('design_not_approved')) return true;
    if (lower.includes('not-approved')) return true;
    if (lower.includes('not_approved')) return true;
    if (lower.startsWith('status: not approved')) return true;
    if (lower.startsWith('status: rejected')) return true;
    if (lower.startsWith('status: refused')) return true;
    if (lower.startsWith('verdict: not approved')) return true;
    if (lower.startsWith('verdict: rejected')) return true;
    if (lower.startsWith('decision: not approved')) return true;
    if (lower.startsWith('decision: rejected')) return true;
    return false;
  };
  let designNotApproved = false;
  if (typeof sheetReview === 'string') {
    designNotApproved = reviewTextNotApproved(sheetReview);
  } else if (isRecord(sheetReview)) {
    const approvedValue = sheetReview['approved'] !== undefined ? sheetReview['approved'] : sheetReview['design-approved'] !== undefined ? sheetReview['design-approved'] : sheetReview['isApproved'];
    if (approvedValue === false) designNotApproved = true;
    const statusValue = sheetReview['status'] !== undefined ? sheetReview['status'] : sheetReview['verdict'] !== undefined ? sheetReview['verdict'] : sheetReview['decision'] !== undefined ? sheetReview['decision'] : sheetReview['approval'];
    if (typeof statusValue === 'string' && notApprovedWords.includes(statusValue.trim().toLowerCase())) designNotApproved = true;
    if (typeof statusValue === 'string' && statusValue.trim().toLowerCase() === 'not approved') designNotApproved = true;
  }
  if (designNotApproved) fail('DESIGN_NOT_APPROVED', 'sheet-review does not approve the design for final checks');
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') facts[key] = input[key];
  }
  const prompt = 'Run code plus vision checks on the final tables and pictures. Use the plan.txt, plan.md and sheet-review facts. Produce final-check-report describing table checks, picture checks, code results, vision results, issues, and verdict.';
  const reply: unknown = await deps.model({ prompt, facts });
  if (!isRecord(reply)) fail('VALIDATION_FAILED', 'model reply must be an object');
  const report = (reply as Record<string, unknown>)['final-check-report'];
  const reportOk = (typeof report === 'string' && report.trim().length > 0) || (isRecord(report) && Object.keys(report).length > 0) || (Array.isArray(report) && report.length > 0);
  if (!reportOk) {
    const replyError = (reply as Record<string, unknown>)['error'];
    const replyCode = (reply as Record<string, unknown>)['code'];
    const candidate = typeof replyError === 'string' ? replyError : typeof replyCode === 'string' ? replyCode : '';
    const allowed = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'];
    if (allowed.includes(candidate)) fail(candidate, 'model reply signals failure');
    fail('VALIDATION_FAILED', 'model reply must contain a non-empty final-check-report');
  }
  return { 'final-check-report': report } as Record<string, unknown>;
}