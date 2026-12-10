function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function parseBooleanFlag(value: unknown, name: string): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') {
      return true;
    }
    if (normalized === 'false' || normalized === '') {
      return false;
    }
  }
  return fail('INVALID_INPUTS', name + ' must be a boolean');
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    return fail('INVALID_INPUTS', name + ' is required and must be a non-empty string');
  }
  return value.trim();
}

function optionalPath(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    return fail('INVALID_INPUTS', 'replies-path must be a string when provided');
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export async function executeCheckInputs(input: Record<string, unknown>, deps: { 'read-recorded-replies': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_INPUTS', 'input must be an object');
  }
  const designRef = requiredString(input['design-ref'], 'design-ref');
  const planName = requiredString(input['plan-name'], 'plan-name');
  if (designRef.includes(' ')) {
    return fail('VALIDATION_FAILED', 'design-ref must not contain spaces');
  }
  if (planName.includes(' ')) {
    return fail('VALIDATION_FAILED', 'plan-name must not contain spaces');
  }
  const lowerDesignRef = designRef.toLowerCase();
  if (
    lowerDesignRef.includes('unapproved') ||
    lowerDesignRef.includes('not-approved') ||
    lowerDesignRef.includes('pending-approval') ||
    lowerDesignRef.startsWith('draft:') ||
    lowerDesignRef.startsWith('draft/')
  ) {
    return fail('DESIGN_NOT_APPROVED', 'design-ref does not refer to an approved design');
  }
  const mockFlag = parseBooleanFlag(input['mock-flag'], 'mock-flag');
  const followFlag = parseBooleanFlag(input['follow-flag'], 'follow-flag');
  const repliesPath = optionalPath(input['replies-path']);
  const validatedInputs: Record<string, unknown> = {
    'design-ref': designRef,
    'plan-name': planName,
    'mock-flag': mockFlag,
    'replies-path': repliesPath,
    'follow-flag': followFlag,
  };
  if (!mockFlag) {
    return {
      'validated-inputs': validatedInputs,
      'replay-source': 'live',
    };
  }
  const replayPath = repliesPath !== null ? repliesPath : '.planfactory/runs/newest-committed-run/replies.json';
  const reader = deps ? deps['read-recorded-replies'] : undefined;
  if (typeof reader !== 'function') {
    return fail('VALIDATION_FAILED', 'read-recorded-replies dependency is required in mock mode');
  }
  let result: Record<string, unknown>;
  try {
    result = await reader('read', { path: replayPath });
  } catch (caught) {
    if (caught instanceof Error) {
      throw caught;
    }
    return fail('VALIDATION_FAILED', 'read-recorded-replies failed');
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return fail('VALIDATION_FAILED', 'recorded replies result must be an object');
  }
  const content: unknown = result.content;
  if (
    content === undefined ||
    content === null ||
    (typeof content === 'string' && content.trim() === '') ||
    (Array.isArray(content) && content.length === 0)
  ) {
    return fail('VALIDATION_FAILED', 'recorded replies content is empty');
  }
  return {
    'validated-inputs': validatedInputs,
    'replay-source': replayPath,
  };
}