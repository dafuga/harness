const DECLARED_ERRORS = new Set(['INVALID_BUILD_REQUEST','TRACKER_ITEM_NOT_FOUND','RECEIPT_NOT_FOUND','BUDGET_CAP_EXCEEDED','MODULE_UNIT_TESTS_FAILED','PART_REVIEW_FAILED','TEST_FACTORY_FAILED','BUILD_CANCELLED']);
type CodedError = Error & { code: string };
function makeError(code: string, message: string): CodedError {
  const err = new Error(message) as CodedError;
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function textOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
function partName(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (isRecord(value)) {
    return textOrEmpty(value['part']) || textOrEmpty(value['name']) || textOrEmpty(value['id']) || textOrEmpty(value['title']);
  }
  return '';
}
function collectParts(plan: Record<string, unknown>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const addFrom = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    for (const entry of value) {
      const name = partName(entry);
      if (name && !seen.has(name)) {
        seen.add(name);
        result.push(name);
      }
    }
  };
  addFrom(plan['parts']);
  addFrom(plan['settledParts']);
  addFrom(plan['toBuild']);
  return result;
}
function normalizeThrown(err: unknown, fallbackCode: string, fallbackMessage: string): CodedError {
  let code = '';
  let message = fallbackMessage;
  if (err !== null && typeof err === 'object') {
    const maybe = err as { code?: unknown; message?: unknown };
    if (typeof maybe.code === 'string') code = maybe.code;
    if (typeof maybe.message === 'string' && maybe.message) message = maybe.message;
  }
  if (code && DECLARED_ERRORS.has(code)) return makeError(code, message);
  return makeError(fallbackCode, message);
}
export async function executePrepareTargetsAndJudge(input: Record<string, unknown>, deps: { target: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError('INVALID_BUILD_REQUEST', 'settled-plan and target are missing');
  }
  const settledPlanRaw = input['settled-plan'] ?? input['settledPlan'] ?? input['settled_plan'];
  if (!isRecord(settledPlanRaw)) {
    throw makeError('INVALID_BUILD_REQUEST', 'settled-plan is missing');
  }
  const settledPlan: Record<string, unknown> = settledPlanRaw;
  const targetRaw = input['target'];
  if (targetRaw === undefined || targetRaw === null || (typeof targetRaw === 'string' && targetRaw.trim() === '') || (Array.isArray(targetRaw) && targetRaw.length === 0) || (isRecord(targetRaw) && Object.keys(targetRaw).length === 0)) {
    throw makeError('INVALID_BUILD_REQUEST', 'target is missing');
  }
  if (!deps || typeof deps.target !== 'function') {
    throw makeError('INVALID_BUILD_REQUEST', 'target adapter is missing');
  }
  let targets: unknown[];
  let host = 'dcnuc3';
  let targetName = '';
  const planHost = textOrEmpty(settledPlan['host']);
  if (planHost) host = planHost;
  const planTarget = textOrEmpty(settledPlan['target']);
  if (planTarget) targetName = planTarget;
  if (Array.isArray(targetRaw)) {
    targets = [...targetRaw];
    const first = targetRaw[0];
    if (isRecord(first)) {
      const h = textOrEmpty(first['host']) || textOrEmpty(first['hostname']);
      if (h) host = h;
      const n = textOrEmpty(first['target']) || textOrEmpty(first['name']) || textOrEmpty(first['id']);
      if (n) targetName = n;
    } else if (typeof first === 'string' && first.trim() && !targetName) {
      targetName = first.trim();
    }
  } else if (typeof targetRaw === 'string') {
    const trimmed = targetRaw.trim();
    targets = [trimmed];
    if (trimmed.startsWith('host:')) {
      const h = trimmed.slice(5).trim();
      if (h) host = h;
    } else if (!targetName) {
      targetName = trimmed;
    }
  } else if (isRecord(targetRaw)) {
    const nested = targetRaw['targets'];
    targets = Array.isArray(nested) && nested.length > 0 ? [...nested] : [targetRaw];
    const h = textOrEmpty(targetRaw['host']) || textOrEmpty(targetRaw['hostname']);
    if (h) host = h;
    const n = textOrEmpty(targetRaw['target']) || textOrEmpty(targetRaw['name']) || textOrEmpty(targetRaw['id']);
    if (n) targetName = n;
  } else {
    targets = [targetRaw];
  }
  if (!targetName) targetName = planTarget || 'production-web';
  let result: Record<string, unknown>;
  try {
    result = await deps.target('prepare', { targets, plan: settledPlan });
  } catch (err) {
    throw normalizeThrown(err, 'BUILD_CANCELLED', 'target preparation failed');
  }
  if (!isRecord(result)) {
    throw makeError('BUILD_CANCELLED', 'target preparation failed');
  }
  if (result['ok'] === false) {
    const codeRaw = result['code'];
    const code = typeof codeRaw === 'string' && DECLARED_ERRORS.has(codeRaw) ? codeRaw : 'BUILD_CANCELLED';
    throw makeError(code, textOrEmpty(result['message']) || 'target preparation failed');
  }
  const preparedTargets: unknown = result['prepared'] !== undefined ? result['prepared'] : targets;
  const parts = collectParts(settledPlan);
  const judgeRows = parts.map((part) => ({ part, target: targetName, host, status: 'pending-review' }));
  return { 'prepared-targets': preparedTargets, 'judge-rows': judgeRows };
}
