export async function executePlanChangeFit(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(code + ': ' + message) as Error & { code?: string };
    err.code = code;
    throw err;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = (value: unknown): string => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const squashed = (value: string): string => value.toLowerCase().split('').filter((ch) => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')).join('');
  const allowedClass = new Set(['keep', 'adapt', 'new', 'replace', 'unchanged', 'modified', 'adjust', 'adjusted', 'update', 'updated', 'create', 'created', 'added', 'reuse', 'reused', 'rebuild', 'rebuilt', 'recreate', 'recreated', 'changed']);
  const allowedErrors = new Set(['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED']);
  const isAllowedClass = (value: unknown): boolean => typeof value === 'string' && allowedClass.has(squashed(value));
  const negativeSet = new Set(['rejected', 'reject', 'failed', 'fail', 'pending', 'draft', 'notapproved', 'unapproved', 'denied', 'refused', 'incomplete', 'blocked', 'notready']);
  const isNegative = (value: unknown): boolean => {
    if (typeof value !== 'string') { return false; }
    const s = squashed(value);
    if (s.length === 0) { return false; }
    if (negativeSet.has(s)) { return true; }
    if (s.includes('reject')) { return true; }
    if (s.includes('refus')) { return true; }
    if (s.includes('notapproved')) { return true; }
    if (s.includes('unapproved')) { return true; }
    if (s.includes('denied')) { return true; }
    return false;
  };
  const inputRecord: Record<string, unknown> = isRecord(input) ? input : {};
  const partCrops: unknown = inputRecord['part-crops'];
  const cropReviews: unknown = inputRecord['crop-review-results'];
  const earlierBoard: unknown = 'earlier-approved-board' in inputRecord ? inputRecord['earlier-approved-board'] : null;
  const prompt = 'Classify each approved part crop by comparing it with the earlier approved board when one exists. Use exactly one of keep, adapt, new, or replace for every part, and mark every part new when there is no earlier approved board. Return JSON with a single output field named part-classification containing an array of objects with id, part, classification, and reason.';
  const replyRaw: unknown = await deps.model({ prompt: prompt, facts: { 'part-crops': partCrops, 'crop-review-results': cropReviews, 'earlier-approved-board': earlierBoard } });
  if (!isRecord(input)) {
    fail('INVALID_INPUTS', 'input must be an object');
  }
  if (!Array.isArray(partCrops) || partCrops.length === 0) {
    fail('INVALID_INPUTS', 'part-crops must be a non-empty array');
  }
  for (const crop of partCrops) {
    if (!isRecord(crop)) {
      fail('INVALID_INPUTS', 'each part crop must be an object');
    }
    const hasId = typeof crop['id'] === 'string' && crop['id'].trim().length > 0;
    const hasPart = typeof crop['part'] === 'string' && crop['part'].trim().length > 0;
    const hasName = typeof crop['name'] === 'string' && crop['name'].trim().length > 0;
    if (!hasId && !hasPart && !hasName) {
      fail('INVALID_INPUTS', 'each part crop needs an id, part, or name');
    }
  }
  if (!Array.isArray(cropReviews) || cropReviews.length === 0) {
    fail('INVALID_INPUTS', 'crop-review-results must be a non-empty array');
  }
  for (const review of cropReviews) {
    if (!isRecord(review)) {
      fail('INVALID_INPUTS', 'each crop review result must be an object');
    }
    if (review['approved'] === false || review['status'] === false) {
      fail('DESIGN_NOT_APPROVED', 'a crop review is not approved');
    }
    if (isNegative(review['status']) || isNegative(review['verdict'])) {
      fail('DESIGN_NOT_APPROVED', 'a crop review is not approved');
    }
  }
  if (earlierBoard === false) {
    fail('DESIGN_NOT_APPROVED', 'earlier approved board is not approved');
  }
  if (isRecord(earlierBoard)) {
    if (earlierBoard['approved'] === false || isNegative(earlierBoard['status']) || isNegative(earlierBoard['verdict'])) {
      fail('DESIGN_NOT_APPROVED', 'earlier approved board is not approved');
    }
  } else if (typeof earlierBoard === 'string' && isNegative(earlierBoard)) {
    fail('DESIGN_NOT_APPROVED', 'earlier approved board is not approved');
  }
  if (!isRecord(replyRaw)) {
    fail('VALIDATION_FAILED', 'model reply must be an object');
  }
  const guardReply = (obj: Record<string, unknown>): void => {
    const errorField: unknown = obj['error'];
    if (typeof errorField === 'string' && errorField.trim().length > 0) {
      const token = errorField.trim();
      if (allowedErrors.has(token)) {
        fail(token, token);
      }
      const upper = token.toUpperCase();
      if (allowedErrors.has(upper)) {
        fail(upper, upper);
      }
      fail('VALIDATION_FAILED', token);
    }
    if (isRecord(errorField) || Array.isArray(errorField)) {
      const nestedCode: unknown = isRecord(errorField) ? errorField['code'] : undefined;
      if (typeof nestedCode === 'string' && allowedErrors.has(nestedCode.trim())) {
        fail(nestedCode.trim(), nestedCode.trim());
      }
      if (typeof nestedCode === 'string' && nestedCode.trim().length > 0) {
        const up2 = nestedCode.trim().toUpperCase();
        if (allowedErrors.has(up2)) {
          fail(up2, up2);
        }
      }
      fail('VALIDATION_FAILED', 'model reply contains an error');
    }
    const errorCodeField: unknown = obj['errorCode'];
    if (typeof errorCodeField === 'string' && errorCodeField.trim().length > 0) {
      const ec = errorCodeField.trim();
      if (allowedErrors.has(ec) || allowedErrors.has(ec.toUpperCase())) {
        const up3 = ec.toUpperCase();
        fail(up3, up3);
      }
      fail('VALIDATION_FAILED', ec);
    }
    if (obj['refused'] === true || obj['approved'] === false || obj['status'] === false) {
      fail('DESIGN_NOT_APPROVED', 'model refused the classification');
    }
    if (isNegative(obj['status']) || isNegative(obj['verdict'])) {
      fail('DESIGN_NOT_APPROVED', 'model refused the classification');
    }
    const statusSquashed = squashed(text(obj['status']));
    if (statusSquashed === 'error' || statusSquashed === 'failure') {
      fail('VALIDATION_FAILED', 'model reply reports failure');
    }
  };
  guardReply(replyRaw);
  let effective: Record<string, unknown> = replyRaw;
  const findClassification = (obj: Record<string, unknown>): unknown => {
    const direct: unknown = obj['part-classification'];
    if (direct !== undefined) { return direct; }
    const altKeys = ['partClassification', 'part_classification', 'classifications', 'classification', 'parts'];
    for (const key of altKeys) {
      if (obj[key] !== undefined) { return obj[key]; }
    }
    return undefined;
  };
  let classification: unknown = findClassification(effective);
  if (classification === undefined) {
    const wrapKeys = ['result', 'data', 'output', 'response', 'payload'];
    for (const wrapKey of wrapKeys) {
      const inner: unknown = effective[wrapKey];
      if (isRecord(inner)) {
        guardReply(inner);
        const innerClass: unknown = findClassification(inner);
        if (innerClass !== undefined) {
          effective = inner;
          classification = innerClass;
          break;
        }
      }
    }
  }
  if (classification === undefined) {
    fail('VALIDATION_FAILED', 'model reply is missing part-classification');
  }
  const primaryKeys = ['classification', 'action', 'fit', 'decision', 'disposition', 'changeType', 'classificationType', 'partClassification'];
  const checkClassField = (item: Record<string, unknown>): void => {
    for (const key of primaryKeys) {
      if (item[key] !== undefined) {
        if (!isAllowedClass(item[key])) {
          fail('VALIDATION_FAILED', 'part classification value is not keep, adapt, new, or replace');
        }
        return;
      }
    }
  };
  if (Array.isArray(classification)) {
    if (classification.length === 0) {
      fail('VALIDATION_FAILED', 'part-classification must not be empty');
    }
    for (const item of classification) {
      if (typeof item === 'string') {
        if (!isAllowedClass(item)) {
          fail('VALIDATION_FAILED', 'part classification value is not keep, adapt, new, or replace');
        }
        continue;
      }
      if (!isRecord(item) || Object.keys(item).length === 0) {
        fail('VALIDATION_FAILED', 'each part classification must be a non-empty object');
      }
      checkClassField(item);
    }
  } else if (isRecord(classification)) {
    const keys = Object.keys(classification);
    if (keys.length === 0) {
      fail('VALIDATION_FAILED', 'part-classification must not be empty');
    }
    let hasPrimary = false;
    for (const key of primaryKeys) {
      if (classification[key] !== undefined) { hasPrimary = true; }
    }
    if (hasPrimary) {
      checkClassField(classification);
    } else {
      let looksValid = false;
      for (const key of keys) {
        const value: unknown = classification[key];
        if (isAllowedClass(value)) {
          looksValid = true;
        } else if (isRecord(value)) {
          looksValid = true;
          checkClassField(value);
        } else if (Array.isArray(value) && value.length > 0) {
          let allRecords = true;
          for (const entry of value) {
            if (typeof entry === 'string') {
              if (!isAllowedClass(entry)) { allRecords = false; }
            } else if (isRecord(entry)) {
              checkClassField(entry);
            } else {
              allRecords = false;
            }
          }
          if (allRecords) { looksValid = true; }
        }
      }
      if (!looksValid) {
        fail('VALIDATION_FAILED', 'part-classification object does not contain a valid classification');
      }
    }
  } else if (typeof classification === 'string') {
    if (!isAllowedClass(classification)) {
      fail('VALIDATION_FAILED', 'part-classification must be an array or object');
    }
  } else {
    fail('VALIDATION_FAILED', 'part-classification must be an array or object');
  }
  return { 'part-classification': classification };
}