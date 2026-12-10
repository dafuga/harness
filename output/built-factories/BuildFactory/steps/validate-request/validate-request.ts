type CodedError = Error & { code: string };

function makeError(code: string, message: string): CodedError {
  const err = new Error(message) as CodedError;
  err.code = code;
  return err;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasAnyContent(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) {
    const entry = value[keys[i]];
    if (isNonEmptyString(entry)) {
      return true;
    }
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      return true;
    }
    if (typeof entry === 'boolean' && entry) {
      return true;
    }
    if (Array.isArray(entry) && entry.length > 0) {
      return true;
    }
    if (isPlainObject(entry) && Object.keys(entry).length > 0) {
      return true;
    }
  }
  return false;
}

function normalizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      out.push(normalizeValue(value[i]));
    }
    return out;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const entry = value[key];
      out[key] = typeof entry === 'string' ? entry.trim() : entry;
    }
    return out;
  }
  return value;
}

function checkStringCap(value: string): void {
  if (value.trim().length > 2048) {
    throw makeError('CAP_EXCEEDED', 'A request field exceeds the maximum supported length.');
  }
}

function validateTextOrObject(value: unknown, field: string): unknown {
  if (isNonEmptyString(value)) {
    checkStringCap(value);
    return value.trim();
  }
  if (isPlainObject(value)) {
    if (Object.keys(value).length === 0 || !hasAnyContent(value)) {
      throw makeError('INVALID_REQUEST', field + ' is missing or invalid.');
    }
    return normalizeValue(value);
  }
  throw makeError('INVALID_REQUEST', field + ' is missing or invalid.');
}

export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isPlainObject(input)) {
    throw makeError('INVALID_REQUEST', 'Request input must be an object.');
  }
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(input);
  } catch {
    throw makeError('INVALID_REQUEST', 'Request input could not be checked.');
  }
  if (typeof serialized === 'string' && serialized.length > 100000) {
    throw makeError('CAP_EXCEEDED', 'Request exceeds the maximum supported size.');
  }
  const rawItem = input['item'];
  const rawKind = input['kind'];
  const rawFrom = input['from'];
  const rawParts = input['parts'];
  const rawCoder = input['coder'];
  const rawEye = input['eye'];
  const rawEnvironment = input['environment'];
  if (rawItem === undefined || rawItem === null) {
    throw makeError('ITEM_NOT_FOUND', 'Build item was not found.');
  }
  let normalizedItem: unknown;
  if (isNonEmptyString(rawItem)) {
    checkStringCap(rawItem);
    normalizedItem = rawItem.trim();
  } else if (typeof rawItem === 'number' && Number.isFinite(rawItem)) {
    normalizedItem = rawItem;
  } else if (isPlainObject(rawItem)) {
    if (Object.keys(rawItem).length === 0 || !hasAnyContent(rawItem)) {
      throw makeError('ITEM_NOT_FOUND', 'Build item was not found.');
    }
    normalizedItem = normalizeValue(rawItem);
  } else if (Array.isArray(rawItem) && rawItem.length === 0) {
    throw makeError('ITEM_NOT_FOUND', 'Build item was not found.');
  } else {
    throw makeError('INVALID_REQUEST', 'item is missing or invalid.');
  }
  const normalizedKind = validateTextOrObject(rawKind, 'kind');
  const normalizedFrom = validateTextOrObject(rawFrom, 'from');
  if (rawParts === undefined || rawParts === null) {
    throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
  }
  let normalizedParts: unknown = rawParts;
  if (Array.isArray(rawParts)) {
    if (rawParts.length === 0) {
      throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
    }
    if (rawParts.length > 100) {
      throw makeError('CAP_EXCEEDED', 'parts exceeds the maximum supported count.');
    }
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      if (isNonEmptyString(part)) {
        checkStringCap(part);
      } else if (isPlainObject(part)) {
        if (Object.keys(part).length === 0 || !hasAnyContent(part)) {
          throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
        }
      } else if (typeof part === 'number' && Number.isFinite(part)) {
        normalizedParts = rawParts;
      } else {
        throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
      }
    }
    normalizedParts = normalizeValue(rawParts);
  } else if (isPlainObject(rawParts)) {
    const partKeys = Object.keys(rawParts);
    if (partKeys.length === 0 || !hasAnyContent(rawParts)) {
      throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
    }
    if (partKeys.length > 100) {
      throw makeError('CAP_EXCEEDED', 'parts exceeds the maximum supported count.');
    }
    normalizedParts = normalizeValue(rawParts);
  } else {
    throw makeError('INVALID_REQUEST', 'parts is missing or invalid.');
  }
  const normalizedCoder = validateTextOrObject(rawCoder, 'coder');
  const normalizedEye = validateTextOrObject(rawEye, 'eye');
  const normalizedEnvironment = validateTextOrObject(rawEnvironment, 'environment');
  const validatedRequest: Record<string, unknown> = {
    item: normalizedItem,
    kind: normalizedKind,
    from: normalizedFrom,
    parts: normalizedParts,
    coder: normalizedCoder,
    eye: normalizedEye,
    environment: normalizedEnvironment
  };
  return { 'validated-request': validatedRequest };
}