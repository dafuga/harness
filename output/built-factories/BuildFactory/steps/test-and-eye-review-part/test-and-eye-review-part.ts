export async function executeTestAndEyeReviewPart(input: Record<string, unknown>, deps: { 'model-spend': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  function text(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }
  function makeError(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  const generatedPartRaw = input['generated-part'];
  const judgeReadyRaw = input['judge-ready'];
  const generatedPart: Record<string, unknown> = isRecord(generatedPartRaw) ? generatedPartRaw : {};
  const judgeReady: Record<string, unknown> = isRecord(judgeReadyRaw) ? judgeReadyRaw : {};
  const partId = text(generatedPart.partId) || text(generatedPart.id);
  const host = text(generatedPart.host) || text(judgeReady.host) || 'dcnuc3';
  const judgeHost = text(judgeReady.host);
  const commit = text(generatedPart.commit) || text(judgeReady.commit);
  const buildId = text(generatedPart.buildId) || text(judgeReady.buildId);
  const planId = text(generatedPart.planId) || text(judgeReady.planId);
  const waveId = text(generatedPart.waveId);
  let validationCode = '';
  let validationMessage = '';
  if (!isRecord(generatedPartRaw)) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part input is required';
  } else if (!isRecord(judgeReadyRaw)) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'judge-ready input is required';
  } else if (!partId) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part partId is required';
  } else if (judgeReady.ready !== true) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'judge-ready is not ready';
  } else if (text(generatedPart.status) && text(generatedPart.status) !== 'generated') {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part status must be generated';
  } else if (host && host !== 'dcnuc3') {
    validationCode = 'HOST_UNAVAILABLE';
    validationMessage = 'part host must be dcnuc3';
  } else if (judgeHost && judgeHost !== 'dcnuc3') {
    validationCode = 'HOST_UNAVAILABLE';
    validationMessage = 'judge host must be dcnuc3';
  } else if (text(generatedPart.commit) && text(judgeReady.commit) && text(generatedPart.commit) !== text(judgeReady.commit)) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part and judge-ready commits differ';
  } else if (text(generatedPart.buildId) && text(judgeReady.buildId) && text(generatedPart.buildId) !== text(judgeReady.buildId)) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part and judge-ready buildIds differ';
  } else if (text(generatedPart.planId) && text(judgeReady.planId) && text(generatedPart.planId) !== text(judgeReady.planId)) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated-part and judge-ready planIds differ';
  } else if (Array.isArray(judgeReady.parts) && partId && judgeReady.parts.indexOf(partId) === -1) {
    validationCode = 'PLAN_NOT_APPROVED';
    validationMessage = 'generated part is not in judge-ready parts';
  }
  function refusedOutput(reason: string): Record<string, unknown> {
    const summary = reason || 'prepare-judge guard refused the part test';
    return {
      'part-test-result': {
        id: partId,
        partId: partId,
        title: text(generatedPart.title),
        status: 'refused',
        passed: false,
        ready: false,
        waveId: waveId,
        buildId: buildId,
        planId: planId,
        host: host || 'dcnuc3',
        commit: commit,
        checks: [{ name: 'prepare-judge', passed: false, summary: summary }],
        failures: [{ name: 'prepare-judge', tier: 1, code: 'REFUSED', passed: false, summary: summary }],
        tier1Failures: [{ name: 'prepare-judge', tier: 1, code: 'REFUSED', passed: false, summary: summary }],
        eyeReview: { status: 'refused', verdict: 'refused', summary: summary, spendUsd: 0, budgetCapUsd: 0.5, timeoutSeconds: 150, reviewedFailures: 0 },
        spendUsd: 0,
        budgetCapUsd: 0.5,
        timeoutSeconds: 150,
        summary: summary
      }
    };
  }
  let toolResult: Record<string, unknown> = {};
  let toolRefusalReason = '';
  let toolErrorCode = '';
  let toolErrorMessage = '';
  let toolErrorRef: unknown = null;
  const tools = deps.tools || {};
  const prepareJudge = tools['prepare-judge'];
  if (typeof prepareJudge === 'function') {
    try {
      const rawToolResult = await prepareJudge({
        'generated-part': generatedPart,
        'judge-ready': judgeReady,
        partId: partId,
        id: partId,
        host: host,
        commit: commit,
        buildId: buildId,
        planId: planId,
        waveId: waveId,
        parts: judgeReady.parts
      });
      if (isRecord(rawToolResult)) {
        toolResult = rawToolResult;
      }
      if (toolResult.refused === true || toolResult.ok === false || toolResult.status === 'refused' || toolResult.ready === false) {
        toolRefusalReason = text(toolResult.reason) || text(toolResult.message) || text(toolResult.summary) || 'prepare-judge guard refused the part test';
      }
    } catch (err) {
      toolErrorRef = err;
      const message = err instanceof Error ? err.message : String(err);
      let code = '';
      if (isRecord(err)) {
        code = text((err as Record<string, unknown>).code);
      }
      toolErrorMessage = message;
      toolErrorCode = code;
      const haystack = (code + ' ' + message).toLowerCase();
      if (haystack.indexOf('refus') !== -1 || haystack.indexOf('denied') !== -1 || haystack.indexOf('forbidden') !== -1 || haystack.indexOf('not approved') !== -1 || haystack.indexOf('plan_not_approved') !== -1 || haystack.indexOf('guard') !== -1) {
        toolRefusalReason = message || 'prepare-judge guard refused the part test';
      }
    }
  }
  const reply = await deps.model({
    prompt: 'Run the part tester code checks for this generated part on host dcnuc3, then do an AI eye review of tier-1 failures only. Respect a 0.50 USD spend cap and a 150 second timeout. Return a part-test-result object with status, passed, ready, checks, failures, tier1Failures, eyeReview, spendUsd, budgetCapUsd, timeoutSeconds, host, commit, buildId, planId, waveId and summary for the requested part only.',
    facts: {
      'generated-part': generatedPart,
      'judge-ready': judgeReady,
      'prepare-judge': toolResult,
      toolResult: toolResult,
      partId: partId,
      host: host,
      commit: commit,
      buildId: buildId,
      planId: planId,
      waveId: waveId,
      budgetCapUsd: 0.5,
      timeoutSeconds: 150
    }
  });
  if (validationCode) {
    throw makeError(validationCode, validationMessage);
  }
  if (toolErrorRef !== null && !toolRefusalReason) {
    if (toolErrorRef instanceof Error) {
      throw toolErrorRef;
    }
    throw makeError(toolErrorCode || 'HOST_UNAVAILABLE', toolErrorMessage || 'prepare-judge tool failed');
  }
  if (toolRefusalReason) {
    if (isRecord(reply)) {
      const modelOutput = reply['part-test-result'];
      if (isRecord(modelOutput) && text(modelOutput.status) === 'refused') {
        return { 'part-test-result': modelOutput };
      }
    }
    return refusedOutput(toolRefusalReason);
  }
  if (!isRecord(reply)) {
    throw makeError('MODEL_BAD_REPLY', 'model reply must be an object');
  }
  if (reply.refused === true || reply.ok === false) {
    const reason = text(reply.reason) || text(reply.message) || text(reply.summary) || 'model refused the eye review';
    return refusedOutput(reason);
  }
  const output = reply['part-test-result'];
  if (isRecord(output)) {
    return { 'part-test-result': output };
  }
  if (text(reply.partId) || text(reply.id)) {
    return { 'part-test-result': reply };
  }
  throw makeError('MODEL_BAD_REPLY', 'model reply must contain a part-test-result object');
}