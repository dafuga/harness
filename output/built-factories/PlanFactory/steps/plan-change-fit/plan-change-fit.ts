export async function executePlanChangeFit(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const textOf = (value: unknown): string => typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!isRecord(input)) {
    return fail('INVALID_INPUTS', 'input must be an object holding part-crops, crop-review-results, and earlier-approved-board');
  }
  const partCrops: unknown = input['part-crops'];
  const cropReviewResults: unknown = input['crop-review-results'];
  const earlierApprovedBoard: unknown = 'earlier-approved-board' in input ? input['earlier-approved-board'] : null;
  if (partCrops === undefined || partCrops === null || (typeof partCrops === 'string' && partCrops.trim() === '')) {
    return fail('INVALID_INPUTS', 'part-crops must be supplied');
  }
  if (cropReviewResults === undefined || cropReviewResults === null || (typeof cropReviewResults === 'string' && cropReviewResults.trim() === '')) {
    return fail('INVALID_INPUTS', 'crop-review-results must be supplied');
  }
  if (earlierApprovedBoard === undefined) {
    return fail('INVALID_INPUTS', 'earlier-approved-board must be supplied as a board value or null');
  }
  if (!deps || typeof deps.model !== 'function') {
    return fail('VALIDATION_FAILED', 'model access must be supplied by the host');
  }
  const prompt = 'Compare every supplied part crop with the earlier approved board when one exists and use the crop review results as evidence for each part. '
    + 'Classify each part as exactly one of keep, adapt, new, or replace: keep when it matches the earlier approved board, adapt when it needs a small adjustment to fit, new when it was not on the earlier approved board, and replace when it must be substituted. '
    + 'When there is no earlier approved board, mark every part as new. '
    + 'Return only a JSON object with the field part-classification, holding one entry per part with its part-id, classification, and a short reason.';
  const facts: Record<string, unknown> = {
    'part-crops': partCrops,
    'crop-review-results': cropReviewResults,
    'earlier-approved-board': earlierApprovedBoard,
  };
  const reply: unknown = await deps.model({ prompt, facts });
  if (!isRecord(reply)) {
    return fail('VALIDATION_FAILED', 'model reply must be an object containing part-classification');
  }
  const boardNotApproved = (board: unknown): boolean => {
    if (typeof board === 'string') {
      const text = textOf(board);
      return text === 'draft' || text === 'pending' || text === 'rejected' || text === 'not-approved' || text === 'not approved' || text === 'unapproved';
    }
    if (!isRecord(board)) {
      return false;
    }
    const record: Record<string, unknown> = board;
    const contentKeys = ['board-id', 'boardId', 'id', 'page-id', 'pageId', 'parts', 'sections', 'part-ids'];
    const hasContent = contentKeys.some((key) => {
      const value: unknown = record[key];
      if (value === undefined || value === null) return false;
      if (typeof value === 'string') return value.trim() !== '';
      if (Array.isArray(value)) return value.length > 0;
      return true;
    });
    if (!hasContent) {
      return false;
    }
    if (record['approved'] === false || record['is-approved'] === false || record['isApproved'] === false) {
      return true;
    }
    const statusKeys = ['status', 'state', 'approval-status', 'approvalStatus', 'review-status'];
    for (const key of statusKeys) {
      const text = textOf(record[key]);
      if (text === 'draft' || text === 'pending' || text === 'rejected' || text === 'not-approved' || text === 'not approved' || text === 'unapproved' || text.includes('not approved') || text.includes('not-approved')) {
        return true;
      }
    }
    return false;
  };
  if (boardNotApproved(earlierApprovedBoard)) {
    return fail('DESIGN_NOT_APPROVED', 'the earlier supplied board is not approved, so parts cannot be classified against it');
  }
  const replyStatus = textOf(reply['status']);
  const replyError = textOf(reply['error']);
  if (reply['refused'] === true || reply['refusal'] === true || replyStatus === 'refused' || replyStatus === 'rejected' || replyError === 'design_not_approved' || replyError === 'design-not-approved' || replyError.includes('not approved')) {
    return fail('DESIGN_NOT_APPROVED', 'the model refused to classify parts against an approved board');
  }
  if (!('part-classification' in reply)) {
    return fail('VALIDATION_FAILED', 'model reply is missing part-classification');
  }
  const classification: unknown = reply['part-classification'];
  if (classification === undefined || classification === null || typeof classification === 'number' || typeof classification === 'boolean') {
    return fail('VALIDATION_FAILED', 'part-classification must hold the classification for every part');
  }
  const hasParts = Array.isArray(partCrops) ? partCrops.length > 0 : isRecord(partCrops) ? Object.keys(partCrops).length > 0 : typeof partCrops === 'string' ? partCrops.trim() !== '' : true;
  if (typeof classification === 'string') {
    const text = textOf(classification);
    if (text === '' || text.includes('placeholder')) {
      return fail('VALIDATION_FAILED', 'part-classification must hold the classification for every part');
    }
  }
  if (Array.isArray(classification) && hasParts && classification.length === 0) {
    return fail('VALIDATION_FAILED', 'part-classification must not be empty');
  }
  if (isRecord(classification) && hasParts && Object.keys(classification).length === 0) {
    return fail('VALIDATION_FAILED', 'part-classification must not be empty');
  }
  return { 'part-classification': classification };
}