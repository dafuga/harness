export async function executeGeneratePart(input: Record<string, unknown>, deps: { 'model-spend': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const waveContracts: unknown = input['wave-contracts'];
  const reusableParts: unknown = input['reusable-parts'];
  if (waveContracts === undefined || waveContracts === null || reusableParts === undefined || reusableParts === null) {
    throw makeError('PLAN_NOT_APPROVED', 'wave-contracts and reusable-parts are required');
  }
  const waveIsArray = Array.isArray(waveContracts);
  const waveIsObject = typeof waveContracts === 'object' && waveContracts !== null;
  if (!waveIsArray && !waveIsObject) {
    throw makeError('PLAN_NOT_APPROVED', 'wave-contracts must be a list or an object');
  }
  if (waveIsArray && (waveContracts as unknown[]).length === 0) {
    throw makeError('PLAN_NOT_APPROVED', 'wave-contracts must not be empty');
  }
  if (!waveIsArray && waveIsObject && Object.keys(waveContracts as Record<string, unknown>).length === 0) {
    throw makeError('PLAN_NOT_APPROVED', 'wave-contracts must not be empty');
  }
  const reusableIsArray = Array.isArray(reusableParts);
  const reusableIsObject = typeof reusableParts === 'object' && reusableParts !== null;
  if (!reusableIsArray && !reusableIsObject) {
    throw makeError('PLAN_NOT_APPROVED', 'reusable-parts must be a list or an object');
  }
  const contracts: unknown[] = waveIsArray ? (waveContracts as unknown[]) : [waveContracts];
  for (const contract of contracts) {
    if (contract !== null && typeof contract === 'object' && !Array.isArray(contract)) {
      const entry = contract as Record<string, unknown>;
      if (entry['planApproved'] === false) {
        throw makeError('PLAN_NOT_APPROVED', 'Wave contract plan is not approved');
      }
      const budgetPerAttempt = entry['budgetUsdPerAttempt'];
      if (typeof budgetPerAttempt === 'number' && budgetPerAttempt < 0.25) {
        throw makeError('BUDGET_CAP_REACHED', 'Wave contract budget is below the $0.25 reservation for one attempt');
      }
      const budgetAlt = entry['budgetUsd'];
      if (typeof budgetAlt === 'number' && budgetAlt < 0.25) {
        throw makeError('BUDGET_CAP_REACHED', 'Wave contract budget is below the $0.25 reservation for one attempt');
      }
    }
  }
  const spendFn = deps['model-spend'];
  if (typeof spendFn === 'function') {
    const spendResult = await spendFn('reserve', { amountUsd: 0.25 });
    if (!spendResult || typeof spendResult !== 'object' || spendResult['ok'] !== true) {
      throw makeError('BUDGET_CAP_REACHED', 'Model spend reservation was not granted');
    }
  }
  let queued: unknown = undefined;
  const queueTool = deps.tools['queue-wave-contracts'];
  if (typeof queueTool === 'function') {
    queued = await queueTool({ 'wave-contracts': waveContracts, 'reusable-parts': reusableParts });
  }
  let judge: unknown = undefined;
  const judgeTool = deps.tools['prepare-judge'];
  if (typeof judgeTool === 'function') {
    judge = await judgeTool({ 'wave-contracts': waveContracts, 'reusable-parts': reusableParts });
  }
  const reply = await deps.model({
    prompt: 'Generate and wire one part from its module task contract. Parts run in a wave pool of up to 12, each attempt is capped at 17 minutes with a $0.25 reservation, and script, wire and write failures are retried. Use the queued wave contracts and the prepared judge context, reuse the listed reusable parts, and return generated-part describing the wired part.',
    facts: {
      'wave-contracts': waveContracts,
      'reusable-parts': reusableParts,
      'queue-wave-contracts': queued,
      'prepare-judge': judge
    }
  });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('HOST_UNAVAILABLE', 'Model reply must be an object containing generated-part');
  }
  const generated: unknown = reply['generated-part'];
  if (generated === undefined || generated === null) {
    throw makeError('HOST_UNAVAILABLE', 'Model reply is missing generated-part');
  }
  if (typeof generated === 'string' && generated.trim().length === 0) {
    throw makeError('HOST_UNAVAILABLE', 'Model reply generated-part must not be empty');
  }
  if (typeof generated === 'object') {
    if (Array.isArray(generated)) {
      if (generated.length === 0) {
        throw makeError('HOST_UNAVAILABLE', 'Model reply generated-part must not be empty');
      }
      return { 'generated-part': generated };
    }
    const generatedObject = generated as Record<string, unknown>;
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(generatedObject)) {
      const lowered = key.toLowerCase();
      if (lowered.includes('refused') || lowered === 'toolcall' || lowered === 'tool-call' || lowered === 'requestedaction' || lowered === 'requested-action' || lowered === 'actionrequest' || lowered === 'outsideaction' || lowered === 'directtoolcall') {
        continue;
      }
      clean[key] = generatedObject[key];
    }
    if (Object.keys(clean).length === 0) {
      throw makeError('HOST_UNAVAILABLE', 'Model reply generated-part must not be empty');
    }
    return { 'generated-part': clean };
  }
  return { 'generated-part': generated };
}
