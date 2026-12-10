export async function executePlanChangeFit(input: Record<string, unknown>, deps: { ai: { call: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const classificationKey = 'change-fit classification per part: keep/adapt/new/replace';
  const changePlanKey = 'change-plan';
  const codedError = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const isEmptyValue = (value: unknown): boolean => {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string') return value.trim() === '';
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length === 0;
    return false;
  };
  const isValidOutputValue = (value: unknown): boolean => {
    if (typeof value === 'string') return value.trim() !== '';
    if (Array.isArray(value)) return value.length > 0;
    if (value !== null && typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
    return false;
  };
  const firstPresent = (record: Record<string, unknown>, keys: string[]): unknown => {
    let fallback: unknown = undefined;
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        const value = record[key];
        if (!isEmptyValue(value)) return value;
        if (fallback === undefined) fallback = value;
      }
    }
    return fallback;
  };
  const normalizedText = (value: unknown): string => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const indicatesNotApproved = (text: string): boolean => text.includes('not approved') || text.includes('unapproved') || text.includes('not-approved') || text.includes('pending') || text.includes('rejected') || text === 'draft' || text.includes('awaiting') || text.includes('revoked');
  const boardNotApproved = (board: unknown): boolean => {
    if (typeof board === 'string') return indicatesNotApproved(normalizedText(board));
    if (!board || typeof board !== 'object' || Array.isArray(board)) return false;
    const record = board as Record<string, unknown>;
    if (record['approved'] === false) return true;
    const fields = ['status', 'approvalStatus', 'approval', 'state', 'reviewStatus'];
    for (const field of fields) {
      const value = record[field];
      if (typeof value === 'string' && indicatesNotApproved(normalizedText(value))) return true;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const inner = value as Record<string, unknown>;
        if (inner['approved'] === false) return true;
        const innerFields = ['status', 'approvalStatus', 'state'];
        for (const innerField of innerFields) {
          const innerValue = inner[innerField];
          if (typeof innerValue === 'string' && indicatesNotApproved(normalizedText(innerValue))) return true;
        }
      }
    }
    return false;
  };
  const indicatesCaptureFailed = (text: string): boolean => text === 'failed' || text === 'failure' || text === 'not-checked' || text === 'not checked' || text === 'unchecked' || text.includes('capture failed') || text.includes('vision failed') || text.includes('capture-failed') || text.includes('vision-failed');
  const recordCaptureFailed = (record: Record<string, unknown>): boolean => {
    if (record['visionChecked'] === false || record['checked'] === false || record['capturePassed'] === false) return true;
    const fields = ['visionStatus', 'status', 'checkStatus', 'captureStatus', 'visionCheck', 'check'];
    for (const field of fields) {
      const value = record[field];
      if (typeof value === 'string' && indicatesCaptureFailed(normalizedText(value))) return true;
    }
    return false;
  };
  const cropsFailed = (crops: unknown): boolean => {
    if (Array.isArray(crops)) {
      for (const item of crops) {
        if (item && typeof item === 'object' && !Array.isArray(item) && recordCaptureFailed(item as Record<string, unknown>)) return true;
      }
      return false;
    }
    if (crops && typeof crops === 'object') return recordCaptureFailed(crops as Record<string, unknown>);
    if (typeof crops === 'string') return indicatesCaptureFailed(normalizedText(crops));
    return false;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw codedError('INVALID_INPUT', 'Input must be an object containing vision-checked crops, plan-sections output, plan-shared output, and earlier approved board.');
  const crops = firstPresent(input, ['vision-checked crops', 'visionCheckedCrops', 'vision_checked_crops', 'crops']);
  const sections = firstPresent(input, ['plan-sections output', 'planSectionsOutput', 'plan_sections_output', 'planSections']);
  const shared = firstPresent(input, ['plan-shared output', 'planSharedOutput', 'plan_shared_output', 'planShared']);
  const board = firstPresent(input, ['earlier approved board', 'earlierApprovedBoard', 'earlier_approved_board', 'approvedBoard']);
  if (isEmptyValue(crops)) throw codedError('INVALID_INPUT', 'Missing or empty input: vision-checked crops.');
  if (isEmptyValue(sections)) throw codedError('INVALID_INPUT', 'Missing or empty input: plan-sections output.');
  if (isEmptyValue(shared)) throw codedError('INVALID_INPUT', 'Missing or empty input: plan-shared output.');
  if (isEmptyValue(board)) throw codedError('INVALID_INPUT', 'Missing or empty input: earlier approved board.');
  const flagText = normalizedText(input['flag']);
  const flagsValue = input['flags'];
  let disallowed = input['disallowedFlag'] === true || input['disallowed'] === true || input['disallowed-flag'] === true || flagText === 'disallowed' || flagText === 'disallowed-flag' || flagText === 'disallowed_flag';
  if (!disallowed && Array.isArray(flagsValue)) disallowed = flagsValue.some((entry: unknown) => normalizedText(entry).indexOf('disallow') >= 0);
  if (!disallowed && typeof flagsValue === 'string' && normalizedText(flagsValue).indexOf('disallow') >= 0) disallowed = true;
  if (disallowed) throw codedError('DISALLOWED_FLAG', 'Disallowed flag present; change-fit classification cannot run.');
  if (boardNotApproved(board)) throw codedError('DESIGN_NOT_APPROVED', 'Earlier approved board is not approved.');
  if (cropsFailed(crops)) throw codedError('CAPTURE_FAILED', 'Vision-checked crops indicate a failed capture.');
  if (!deps || typeof deps.model !== 'function') throw codedError('AI_VALIDATION_FAILED', 'Model adapter is unavailable.');
  const prompt = 'Compare the new page plan with the earlier approved board and classify each part. Use the vision-checked crops together with the plan-sections output and the plan-shared output supplied as facts. For every part give one class: keep, adapt, new, or replace. Support each class with a short comparison note tied to the earlier approved board or to a crop. Then give a concrete change-plan describing what to keep unchanged, what to adapt, what to add, what to replace or remove, and the section order. Return only an object with these keys: change-fit classification per part: keep/adapt/new/replace and change-plan.';
  const reply: unknown = await deps.model({ prompt: prompt, facts: input });
  let payload: unknown = reply;
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(record, classificationKey) && !Object.prototype.hasOwnProperty.call(record, changePlanKey)) {
      const nested = record['output'] !== undefined ? record['output'] : record['result'] !== undefined ? record['result'] : record['outputs'];
      if (nested && typeof nested === 'object' && !Array.isArray(nested)) payload = nested;
    }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw codedError('AI_VALIDATION_FAILED', 'Model reply must be an object with change-fit classification per part: keep/adapt/new/replace and change-plan.');
  const resultRecord = payload as Record<string, unknown>;
  const classification = resultRecord[classificationKey];
  const changePlan = resultRecord[changePlanKey];
  if (!isValidOutputValue(classification)) throw codedError('AI_VALIDATION_FAILED', 'Model reply is missing a valid change-fit classification per part: keep/adapt/new/replace.');
  if (!isValidOutputValue(changePlan)) throw codedError('AI_VALIDATION_FAILED', 'Model reply is missing a valid change-plan.');
  return { [classificationKey]: classification, [changePlanKey]: changePlan };
}