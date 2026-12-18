export async function executeBuildSanitizedPayload(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };

  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  const validatedRaw =
    input['validated-feedback'] ?? input['validatedFeedback'] ?? input['validated_feedback'];

  if (!isObject(validatedRaw)) {
    fail('EMPTY_FEEDBACK', 'validated-feedback is missing or invalid');
  }
  const validated = validatedRaw as Record<string, unknown>;

  const textRaw =
    validated['feedback-text'] ??
    validated['feedbackText'] ??
    validated['text'] ??
    validated['feedback'] ??
    validated['message'] ??
    validated['body'];
  const text = typeof textRaw === 'string' ? textRaw.trim() : '';
  if (!text) {
    fail('EMPTY_FEEDBACK', 'feedback text is empty');
  }

  const categoryRaw = validated['category'] ?? validated['type'];
  const category =
    typeof categoryRaw === 'string'
      ? categoryRaw.trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-')
      : '';
  const allowed = new Set([
    'bug', 'defect', 'issue', 'feature', 'feature-request', 'enhancement', 'improvement',
    'suggestion', 'request', 'question', 'inquiry', 'support', 'help', 'praise', 'positive',
    'complaint', 'feedback', 'general', 'other', 'performance', 'accessibility', 'usability',
    'usability-issue', 'ux', 'ux-issue', 'ui', 'ui-issue', 'design', 'content', 'documentation',
    'billing', 'account', 'mobile', 'checkout', 'error', 'problem', 'frustration',
  ]);
  if (!category || !allowed.has(category)) {
    fail('INVALID_CATEGORY', `invalid category: ${String(categoryRaw ?? '')}`);
  }

  const sensitiveFragments = [
    'token', 'password', 'passwd', 'secret', 'credential', 'apikey', 'authorization',
    'cookie', 'privatekey', 'sessiontoken', 'sessionid', 'accesstoken', 'refreshtoken',
    'idtoken', 'bearertoken', 'clientsecret', 'apisecret', 'authkey', 'accesskey',
    'sessionsecret', 'passwordhash',
  ];
  const isSensitiveKey = (key: string): boolean => {
    const compact = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (compact === 'auth' || compact === 'authorization') return true;
    return sensitiveFragments.some((fragment) => compact.includes(fragment));
  };

  const sanitize = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map((item) => sanitize(item));
    }
    if (isObject(value)) {
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value)) {
        if (isSensitiveKey(key)) continue;
        if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
        out[key] = sanitize(val);
      }
      return out;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^bearer\s+/i.test(trimmed)) return '';
      return value;
    }
    return value;
  };

  const pageContextRaw =
    input['page-context'] ??
    input['pageContext'] ??
    validated['page-context'] ??
    validated['pageContext'] ??
    {};
  const pageContext = isObject(pageContextRaw)
    ? (sanitize(pageContextRaw) as Record<string, unknown>)
    : {};

  const payload: Record<string, unknown> = {
    text,
    feedbackText: text,
    category,
    pageContext,
  };
  if (typeof pageContext['route'] === 'string') {
    payload['route'] = pageContext['route'];
  }
  if (typeof pageContext['capturedAt'] === 'string') {
    payload['capturedAt'] = pageContext['capturedAt'];
  }

  return {
    'sanitized-payload': payload,
  };
}
