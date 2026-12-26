const DECLARED_ERRORS: string[] = [
  'INVALID_REQUEST',
  'ITEM_NOT_FOUND',
  'CAP_EXCEEDED',
  'MODULE_UNIT_TESTS_FAILED',
  'TEST_FACTORY_FAILED',
];

function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asList(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value)) {
    const out: Record<string, unknown>[] = [];
    for (const item of value) {
      const rec = asRecord(item);
      if (!rec) {
        return null;
      }
      out.push(rec);
    }
    return out;
  }
  const rec = asRecord(value);
  return rec ? [rec] : null;
}

function lower(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

export async function executeLandWaveParts(
  input: Record<string, unknown>,
  deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const { reviews, generatedParts, tests } = waveInputs(input);
  checkTests(tests);
  checkReviews(reviews);
  const paths = generatedPaths(generatedParts);
  checkIdentity(reviews, generatedParts, tests);
  const first = generatedParts[0];
  const part = asString(first['part']) || '';
  const contractId = asString(first['contractId']) || asString(reviews[0]['contractId']) || '';
  const waveId = asString(first['waveId']) || (contractId.indexOf(':') > 0 ? contractId.split(':')[0] : '');
  const message = 'Land reviewed wave parts for ' + (contractId || part);
  if (!deps || typeof deps.git !== 'function') {
    throw makeError('INVALID_REQUEST', 'missing git adapter');
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.git('commit-wave-parts', { paths, message });
  } catch (e) {
    failCommit(e);
  }
  if (!asRecord(reply) || reply['ok'] === false) {
    throw makeError('TEST_FACTORY_FAILED', 'git commit failed');
  }
  const commit = asString(reply['commit']) || '';
  if (reply['ok'] !== true && commit.length === 0) {
    throw makeError('TEST_FACTORY_FAILED', 'git commit failed');
  }
  const landed: Record<string, unknown> = {
    ok: true,
    status: 'landed',
    passed: true,
    part,
    contractId,
    waveId,
    branch: 'build/' + part,
    paths,
    path: paths[0],
    commit,
    message,
  };
  return { 'landed-wave-parts': landed };
}

type Part = Record<string, unknown>;

function waveInputs(input: Part) {
  if (!asRecord(input)) {
    throw makeError('INVALID_REQUEST', 'missing input');
  }
  const reviews = asList(input['part-review']);
  const generatedParts = asList(input['generated-part']);
  const tests = asList(input['module-unit-test-result']);
  if (!reviews || reviews.length === 0) {
    throw makeError('INVALID_REQUEST', 'missing part-review');
  }
  if (!generatedParts || generatedParts.length === 0) {
    throw makeError('INVALID_REQUEST', 'missing generated-part');
  }
  if (!tests || tests.length === 0) {
    throw makeError('INVALID_REQUEST', 'missing module-unit-test-result');
  }
  if (reviews.length > 100 || generatedParts.length > 100 || tests.length > 100) {
    throw makeError('CAP_EXCEEDED', 'too many wave parts');
  }
  return { reviews, generatedParts, tests };
}

function checkTests(tests: Part[]) {
  for (const t of tests) {
    const s = lower(t['status']);
    if (t['passed'] === false || t['ok'] === false || ['failed', 'failure', 'error', 'rejected'].includes(s)) {
      throw makeError('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
    }
    if (!['', 'passed', 'success', 'ok', 'approved'].includes(s) && t['passed'] !== true && t['ok'] !== true) {
      throw makeError('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
    }
    if (t['passed'] !== true && t['ok'] !== true && s.length === 0) {
      throw makeError('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
    }
  }
}

function checkReviews(reviews: Part[]) {
  const failures = ['rejected', 'failed', 'error'];
  const accepted = ['', 'approved', 'passed', 'success'];
  for (const review of reviews) {
    const status = lower(review.status);
    const verdict = lower(review.verdict);
    if (review.passed === false || review.ok === false || failures.includes(status) || failures.includes(verdict)) {
      throw makeError('TEST_FACTORY_FAILED', 'part review failed');
    }
    if (!accepted.includes(status) && review.passed !== true) throw makeError('TEST_FACTORY_FAILED', 'part review failed');
    if (!accepted.includes(verdict) && review.passed !== true) throw makeError('TEST_FACTORY_FAILED', 'part review failed');
    if (Array.isArray(review.findings)) checkFindings(review.findings);
  }
}

function checkFindings(findings: unknown[]) {
  for (const value of findings) {
    const finding = asRecord(value);
    if (finding && (finding.blocking === true || lower(finding.severity) === 'blocking' ||
        lower(finding.severity) === 'error' || lower(finding.severity) === 'critical')) {
      throw makeError('TEST_FACTORY_FAILED', 'part review has blocking findings');
    }
  }
}

function generatedPaths(generatedParts: Part[]) {
  const paths: string[] = [];
  for (const g of generatedParts) {
    const part = asString(g['part']);
    const path = asString(g['path']);
    if (!part) {
      throw makeError('ITEM_NOT_FOUND', 'missing part in generated-part');
    }
    if (!path) {
      throw makeError('ITEM_NOT_FOUND', 'missing path in generated-part');
    }
    if (typeof g['content'] !== 'string' || (g['content'] as string).length === 0) {
      throw makeError('INVALID_REQUEST', 'missing content in generated-part');
    }
    const gs = lower(g['status']);
    if (gs === 'failed' || gs === 'failure' || gs === 'error' || gs === 'rejected') {
      throw makeError('INVALID_REQUEST', 'generated-part failed');
    }
    if (paths.indexOf(path) === -1) {
      paths.push(path);
    }
  }
  if (paths.length === 0) {
    throw makeError('ITEM_NOT_FOUND', 'no wave part paths');
  }
  return paths;
}

function checkIdentity(reviews: Part[], generatedParts: Part[], tests: Part[]) {
  if (reviews.length === 1 && generatedParts.length === 1) {
    const rp = asString(reviews[0]['part']);
    const gp = asString(generatedParts[0]['part']);
    if (rp && gp && rp !== gp) {
      throw makeError('INVALID_REQUEST', 'part mismatch');
    }
    const rc = asString(reviews[0]['contractId']);
    const gc = asString(generatedParts[0]['contractId']);
    if (rc && gc && rc !== gc) {
      throw makeError('INVALID_REQUEST', 'contract mismatch');
    }
    const tc = asString(tests[0]['contractId']);
    if (tc && gc && tc !== gc) {
      throw makeError('INVALID_REQUEST', 'contract mismatch');
    }
    const tp = asString(tests[0]['part']);
    if (tp && gp && tp !== gp) {
      throw makeError('INVALID_REQUEST', 'part mismatch');
    }
  }
}

function failCommit(e: unknown): never {
  const cv: unknown = (e as { code?: unknown }) ? (e as { code?: unknown }).code : undefined;
  if (typeof cv === 'string' && DECLARED_ERRORS.indexOf(cv) !== -1) {
    throw e;
  }
  throw makeError('TEST_FACTORY_FAILED', e instanceof Error ? e.message : 'git commit failed');
}
