export async function executeReviewCrops(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const knownCodes: string[] = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'];
  const fail = (code: string, message: string): Error => {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw fail('INVALID_INPUTS', 'input must be an object containing part-crops');
  }
  const rawCrops: unknown = input['part-crops'] ?? input['partCrops'];
  if (!Array.isArray(rawCrops) || rawCrops.length === 0) {
    throw fail('INVALID_INPUTS', 'part-crops must be a non-empty array');
  }
  const crops: Array<Record<string, unknown>> = [];
  for (const raw of rawCrops) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw fail('INVALID_INPUTS', 'each part crop must be an object');
    }
    const crop = raw as Record<string, unknown>;
    const label = crop['id'] ?? crop['part'] ?? crop['name'] ?? crop['component'];
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw fail('INVALID_INPUTS', 'each part crop needs an id');
    }
    crops.push(crop);
  }
  if (input['design-approved'] === false || input['designApproved'] === false || input['approved'] === false) {
    throw fail('DESIGN_NOT_APPROVED', 'design is not approved for crop review');
  }
  const batchCount = Math.max(1, Math.ceil(crops.length / 5));
  const batches: Array<Array<Record<string, unknown>>> = [];
  let cursor = 0;
  for (let b = 0; b < batchCount; b += 1) {
    const size = Math.floor(crops.length / batchCount) + (b < crops.length % batchCount ? 1 : 0);
    batches.push(crops.slice(cursor, cursor + size));
    cursor += size;
  }
  const summaries: unknown[] = [];
  for (let offset = 0; offset < batches.length; offset += 4) {
    const group = batches.slice(offset, offset + 4);
    const settled = await Promise.allSettled(group.map(async (batch, index) => {
      return {
        batch: offset + index + 1,
        crops: batch.map((crop) => {
          const rawId: unknown = crop['id'];
          const rawPart: unknown = crop['part'];
          const rawFile: unknown = crop['file'];
          const cropId = typeof rawId === 'string' && rawId.length > 0 ? rawId : (typeof rawPart === 'string' ? rawPart : '');
          const cropFile = typeof rawFile === 'string' ? rawFile : '';
          return { id: cropId, part: typeof rawPart === 'string' ? rawPart : '', file: cropFile };
        }),
      };
    }));
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        summaries.push(item.value);
      } else {
        throw fail('VALIDATION_FAILED', 'crop batch preparation failed');
      }
    }
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') {
      facts[key] = input[key];
    }
  }
  facts['part-crops'] = crops;
  const prompt = 'Vision-check the part crops for design fidelity. Use batches of 2-5 crops, with at most 4 batches in parallel. Batches: ' + JSON.stringify(summaries) + '. Return one result per crop with a pass or fail verdict, any visual issues, and confidence. Reply with a JSON object containing the field crop-review-results as an array.';
  let replyRaw: unknown;
  try {
    replyRaw = await deps.model({ prompt, facts });
  } catch (err) {
    if (err instanceof Error) {
      const coded = err as Error & { code?: unknown };
      if (typeof coded.code !== 'string' || coded.code.length === 0) {
        for (const code of knownCodes) {
          if (err.message.includes(code)) {
            coded.code = code;
            break;
          }
        }
      }
    }
    throw err;
  }
  if (!replyRaw || typeof replyRaw !== 'object' || Array.isArray(replyRaw)) {
    throw fail('VALIDATION_FAILED', 'model reply must be an object');
  }
  const reply = replyRaw as Record<string, unknown>;
  let explicitCode: string | null = null;
  for (const field of ['error', 'errorCode', 'error_code', 'code']) {
    const value = reply[field];
    if (typeof value === 'string') {
      for (const code of knownCodes) {
        if (value === code || value.startsWith(code + ':') || value.startsWith(code + ' ')) {
          explicitCode = code;
          break;
        }
      }
    }
    if (explicitCode !== null) { break; }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const nested = value as Record<string, unknown>;
      const nestedCode = nested['code'] ?? nested['error'];
      if (typeof nestedCode === 'string' && knownCodes.includes(nestedCode)) {
        explicitCode = nestedCode;
        break;
      }
    }
  }
  if (explicitCode !== null) {
    throw fail(explicitCode, 'model reply reported a failure');
  }
  if (reply['refused'] === true || reply['refusal'] === true || reply['blocked'] === true || reply['allowed'] === false || reply['approved'] === false || reply['designApproved'] === false || reply['design-approved'] === false) {
    throw fail('DESIGN_NOT_APPROVED', 'design is not approved for crop review');
  }
  const refusalWords: string[] = ['refused', 'refused-action', 'refuse', 'blocked', 'denied', 'rejected', 'not-approved', 'design-not-approved', 'unapproved'];
  for (const field of ['status', 'action', 'decision', 'outcome', 'state']) {
    const value = reply[field];
    if (typeof value === 'string') {
      const lower = value.toLowerCase();
      if (refusalWords.includes(lower) || lower.includes('refus')) {
        throw fail('DESIGN_NOT_APPROVED', 'design is not approved for crop review');
      }
    }
  }
  let output: unknown;
  if ('crop-review-results' in reply) {
    output = reply['crop-review-results'];
  } else if ('cropReviewResults' in reply) {
    output = reply['cropReviewResults'];
  } else if ('crop_review_results' in reply) {
    output = reply['crop_review_results'];
  } else {
    throw fail('VALIDATION_FAILED', 'model reply is missing crop-review-results');
  }
  if (output === undefined || output === null || (typeof output === 'string' && output.trim().length === 0)) {
    throw fail('VALIDATION_FAILED', 'model reply is missing crop-review-results');
  }
  if (typeof output !== 'string' && typeof output !== 'object') {
    throw fail('VALIDATION_FAILED', 'crop-review-results has an invalid shape');
  }
  return { 'crop-review-results': output };
}