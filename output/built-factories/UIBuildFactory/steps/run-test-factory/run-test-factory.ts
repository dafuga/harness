export async function executeRunTestFactory(input: Record<string, unknown>, deps: { 'test-factory': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const asRecord = (value: unknown): Record<string, unknown> | null => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return null;
  };
  const landed = asRecord(input['landed-parts']) ?? {};
  const targetValue = landed['target'];
  const branchValue = landed['branch'];
  const target = typeof targetValue === 'string' && targetValue.length > 0 ? targetValue : typeof branchValue === 'string' && branchValue.length > 0 ? branchValue : 'production-web';
  const partsValue = landed['parts'];
  const partsText = Array.isArray(partsValue) ? partsValue.map((part) => typeof part === 'string' ? part : '').filter((part) => part.length > 0).join(', ') : '';
  const budgetUsd = 0.5;
  const modes: string[] = ['mock', 'live'];
  const prompt = 'Run TestFactory on the built UI page for target ' + target + (partsText.length > 0 ? ' (parts: ' + partsText + ')' : '') + ' in mock mode always and in live AI mode within a $0.50 budget cap. Return test-factory-result with ok and passed fields. The build fails if TestFactory fails.';
  const modelReply = await deps.model({ prompt: prompt, facts: input });
  const request: Record<string, unknown> = { target: target, modes: modes, budgetUsd: budgetUsd };
  let toolReply: Record<string, unknown> = {};
  try {
    toolReply = await deps['test-factory']('invoke', request);
  } catch (caught) {
    let existingCode: string | undefined = undefined;
    if (caught !== null && typeof caught === 'object') {
      const codeValue = (caught as { code?: unknown }).code;
      if (typeof codeValue === 'string' && codeValue.length > 0) {
        existingCode = codeValue;
      }
    }
    if (existingCode === 'BUDGET_CAP_EXCEEDED' || existingCode === 'TEST_FACTORY_FAILED') {
      throw caught;
    }
    throw makeError('TEST_FACTORY_FAILED', 'TEST_FACTORY_FAILED: TestFactory failed on ' + target);
  }
  const toolOkValue = toolReply['ok'];
  const toolPassedValue = toolReply['passed'];
  if (toolOkValue === false || toolPassedValue === false) {
    throw makeError('TEST_FACTORY_FAILED', 'TEST_FACTORY_FAILED: TestFactory did not pass on ' + target);
  }
  let ok = typeof toolOkValue === 'boolean' ? toolOkValue : typeof toolPassedValue === 'boolean' ? toolPassedValue : true;
  let passed = typeof toolPassedValue === 'boolean' ? toolPassedValue : ok;
  const modelObject = asRecord(modelReply);
  let modelResult = modelObject ? asRecord(modelObject['test-factory-result']) : null;
  if (!modelResult && modelObject && (typeof modelObject['ok'] === 'boolean' || typeof modelObject['passed'] === 'boolean')) {
    modelResult = modelObject;
  }
  if (modelResult) {
    const modelBudget = modelResult['budgetUsd'];
    if (typeof modelBudget === 'number' && modelBudget > budgetUsd) {
      throw makeError('BUDGET_CAP_EXCEEDED', 'BUDGET_CAP_EXCEEDED: TestFactory budget cap $0.50 exceeded');
    }
    const modelOkValue = modelResult['ok'];
    const modelPassedValue = modelResult['passed'];
    if (modelOkValue === false || modelPassedValue === false) {
      throw makeError('TEST_FACTORY_FAILED', 'TEST_FACTORY_FAILED: TestFactory did not pass on ' + target);
    }
    if (typeof modelOkValue === 'boolean') {
      ok = modelOkValue;
    }
    if (typeof modelPassedValue === 'boolean') {
      passed = modelPassedValue;
    }
  }
  if (!ok || !passed) {
    throw makeError('TEST_FACTORY_FAILED', 'TEST_FACTORY_FAILED: TestFactory did not pass on ' + target);
  }
  return { 'test-factory-result': { ok: ok, passed: passed } };
}