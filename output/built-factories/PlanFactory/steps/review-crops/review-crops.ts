function makeError(code: string, detail: string): Error {
  const error = new Error(code + ': ' + detail);
  Object.assign(error, { code: code });
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function executeReviewCrops(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError('INVALID_INPUTS', 'input must be an object containing part-crops');
  }
  if (!deps || typeof deps.model !== 'function') {
    throw makeError('INVALID_INPUTS', 'model dependency is missing');
  }
  const partCrops = input['part-crops'];
  if (partCrops === undefined || partCrops === null) {
    throw makeError('INVALID_INPUTS', 'part-crops is missing');
  }
  if (Array.isArray(partCrops)) {
    if (partCrops.length === 0) {
      throw makeError('INVALID_INPUTS', 'part-crops must contain at least one crop');
    }
    for (const crop of partCrops) {
      if (crop === null || crop === undefined) {
        throw makeError('INVALID_INPUTS', 'each crop in part-crops must be present');
      }
      if (typeof crop === 'string' && crop.trim() === '') {
        throw makeError('INVALID_INPUTS', 'each crop in part-crops must be non-empty');
      }
      if (typeof crop === 'number' || typeof crop === 'boolean') {
        throw makeError('INVALID_INPUTS', 'each crop in part-crops must describe a crop image');
      }
      if (typeof crop === 'object' && Object.keys(crop as Record<string, unknown>).length === 0) {
        throw makeError('INVALID_INPUTS', 'each crop in part-crops must describe a crop image');
      }
    }
  } else if (typeof partCrops === 'string') {
    if (partCrops.trim() === '') {
      throw makeError('INVALID_INPUTS', 'part-crops must be non-empty');
    }
  } else if (isRecord(partCrops)) {
    if (Object.keys(partCrops).length === 0) {
      throw makeError('INVALID_INPUTS', 'part-crops must describe at least one crop');
    }
  } else {
    throw makeError('INVALID_INPUTS', 'part-crops must be a list of crops');
  }
  const prompt = 'Vision-check the supplied part crops in batches of 2 to 5 crops, with up to 4 batches handled in parallel. For every crop, check framing, legibility, contrast, alignment and cropping edges. Return crop-review-results with one entry per crop, tied to its cropId and partId, including status, score, issues and notes.';
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt: prompt, facts: input });
  } catch (error) {
    if (error instanceof Error) {
      const errCode = (error as Error & { code?: unknown }).code;
      if (errCode === undefined && error.message === 'BUDGET_CAP_REACHED') {
        Object.assign(error, { code: 'BUDGET_CAP_REACHED' });
      }
      throw error;
    }
    throw makeError('VALIDATION_FAILED', 'model call failed without an error object');
  }
  if (!isRecord(reply)) {
    throw makeError('VALIDATION_FAILED', 'model reply must be an object containing crop-review-results');
  }
  const statusValue = reply['status'];
  const statusText = typeof statusValue === 'string' ? statusValue.trim().toLowerCase() : '';
  const refusalReason = reply['refusalReason'];
  if (
    reply['refused'] === true ||
    reply['approved'] === false ||
    reply['designApproved'] === false ||
    reply['design-approved'] === false ||
    statusText === 'refused' ||
    statusText === 'rejected' ||
    statusText === 'denied' ||
    statusText === 'not-approved' ||
    statusText === 'not_approved' ||
    (typeof refusalReason === 'string' && refusalReason.trim() !== '')
  ) {
    throw makeError('DESIGN_NOT_APPROVED', 'design is not approved for crop review');
  }
  if (!('crop-review-results' in reply)) {
    throw makeError('VALIDATION_FAILED', 'model reply is missing crop-review-results');
  }
  const results = reply['crop-review-results'];
  if (results === undefined || results === null) {
    throw makeError('VALIDATION_FAILED', 'crop-review-results must be present');
  }
  if (typeof results === 'string') {
    const text = results.toLowerCase();
    if (text.includes('not approved') || text.includes('refused')) {
      throw makeError('DESIGN_NOT_APPROVED', 'design is not approved for crop review');
    }
    if (results.trim() === '') {
      throw makeError('VALIDATION_FAILED', 'crop-review-results must be non-empty');
    }
  }
  if (Array.isArray(results) && results.length === 0) {
    throw makeError('VALIDATION_FAILED', 'crop-review-results must contain at least one review');
  }
  if (isRecord(results) && Object.keys(results).length === 0) {
    throw makeError('VALIDATION_FAILED', 'crop-review-results must contain at least one review');
  }
  return { 'crop-review-results': results };
}