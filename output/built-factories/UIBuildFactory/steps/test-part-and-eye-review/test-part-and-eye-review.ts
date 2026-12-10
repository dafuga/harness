export async function executeTestPartAndEyeReview(input: Record<string, unknown>, deps: { spend: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; ssh: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tester: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const isPresent = (value: unknown): boolean => {
    if (value === undefined || value === null) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
    return true;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw makeError('PAGE_TEST_FAILED', 'TestPartAndEyeReview needs an input object with coded-part, judge-config, and wave-contracts.');
  }
  const codedPart = input['coded-part'];
  const judgeConfig = input['judge-config'];
  const waveContracts = input['wave-contracts'];
  if (!isPresent(codedPart) || !isPresent(judgeConfig) || !isPresent(waveContracts)) {
    throw makeError('PAGE_TEST_FAILED', 'Missing input: coded-part, judge-config, and wave-contracts must all be supplied to run the part tester.');
  }
  const prompt = 'Run the part tester against judge rows plus AI eye review (muse-ember-1.1, $0.50/150s cap) on tier-1 visual failures, over host:dcnuc3 SSH or locally inside the wave pool. Use coded-part as the part under test, judge-config rows as judge criteria, and wave-contracts for execution and budget constraints. Return tested-part and test-verdict with judge row results and eye review outcome. If there are no judge rows or the part cannot be tested, refuse instead of inventing a verdict.';
  const facts: Record<string, unknown> = { ...input };
  const reply = (await deps.model({ prompt, facts })) as Record<string, unknown>;
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('PAGE_TEST_FAILED', 'Model reply for test-part-and-eye-review was not an object.');
  }
  const replyError = reply['error'];
  if (typeof replyError === 'string' && replyError.trim().length > 0) {
    throw makeError(replyError, 'Model returned error ' + replyError + ' for test-part-and-eye-review.');
  }
  if (reply['refused'] === true) {
    const reason = typeof reply['reason'] === 'string' && (reply['reason'] as string).trim().length > 0 ? (reply['reason'] as string) : 'Model refused test-part-and-eye-review.';
    throw makeError('PAGE_TEST_FAILED', reason);
  }
  if (reply['status'] === 'refused') {
    throw makeError('PAGE_TEST_FAILED', 'Model refused test-part-and-eye-review.');
  }
  if (!isPresent(reply['tested-part']) || !isPresent(reply['test-verdict'])) {
    throw makeError('PAGE_TEST_FAILED', 'Model reply missing tested-part or test-verdict for test-part-and-eye-review.');
  }
  if (judgeConfig && typeof judgeConfig === 'object' && !Array.isArray(judgeConfig)) {
    const rows = (judgeConfig as Record<string, unknown>)['rows'];
    if (Array.isArray(rows) && rows.length === 0) {
      throw makeError('PAGE_TEST_FAILED', 'Refusing to issue a test verdict because judge-config has no rows to test the coded part against.');
    }
  }
  return {
    'tested-part': reply['tested-part'],
    'test-verdict': reply['test-verdict']
  };
}