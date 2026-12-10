export async function executeTestAndEyeReviewPart(input: Record<string, unknown>, deps: { 'model-spend': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const failWith = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const generatedPart = input['generated-part'];
  const judgeReady = input['judge-ready'];
  const generatedOk = (typeof generatedPart === 'string' && generatedPart.length > 0) || (generatedPart !== null && typeof generatedPart === 'object' && !Array.isArray(generatedPart));
  if (!generatedOk) {
    failWith('PLAN_NOT_APPROVED', 'generated-part is missing');
  }
  const judgeReadyRecord = judgeReady !== null && typeof judgeReady === 'object' && !Array.isArray(judgeReady) ? (judgeReady as Record<string, unknown>) : null;
  const judgeOk = judgeReady === true || (typeof judgeReady === 'string' && (judgeReady === 'true' || judgeReady === 'ready' || judgeReady === 'approved')) || (judgeReadyRecord !== null && (judgeReadyRecord['ready'] === true || judgeReadyRecord['approved'] === true || judgeReadyRecord['judgeReady'] === true || judgeReadyRecord['judge-ready'] === true));
  if (!judgeOk) {
    failWith('PLAN_NOT_APPROVED', 'judge-ready is missing or false');
  }
  const judgePreparation = await deps.tools['prepare-judge']({
    'generated-part': generatedPart,
    'judge-ready': judgeReady,
  });
  let modelReply: Record<string, unknown> = {};
  try {
    modelReply = await deps.model({
      prompt: 'Review the generated part inside the wave pool on dcnuc3. Use the judge preparation result and the generated part facts to assess the part tester code checks, then eye-review any tier-1 failures. Keep model spend at or below the $0.50 cap and within the 150s timeout. Return a part-test-result object with status, checks, tier1Failures, and eyeReview.',
      facts: {
        'generated-part': generatedPart,
        'judge-ready': judgeReady,
        judgePreparation: judgePreparation,
        host: 'dcnuc3',
        budgetCapUsd: 0.5,
        timeoutSeconds: 150,
      },
    });
  } catch (err) {
    throw err;
  }
  if (modelReply === null || typeof modelReply !== 'object' || Array.isArray(modelReply)) {
    failWith('PAGE_TEST_FAILED', 'model reply is not an object');
  }
  const partTestResult = modelReply['part-test-result'];
  if (partTestResult === null || typeof partTestResult !== 'object' || Array.isArray(partTestResult)) {
    failWith('PAGE_TEST_FAILED', 'model reply is missing a part-test-result object');
  }
  return { 'part-test-result': partTestResult };
}
