export async function executeDiagnoseFailures(input: Record<string, unknown>, deps: { "model-spend": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
 const fail = (code: string, message: string): Error => { const err = new Error(message) as Error & { code: string }; err.code = code; return err; };
 function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
 if (!isRecord(input)) { throw fail('CONTRACT_VALIDATION_FAILED', 'Input must be an object with stepResults, seamChecks, seamFailures, and baselineDiff'); }
 const neededKeys = ['stepResults', 'seamChecks', 'seamFailures', 'baselineDiff'];
 for (const key of neededKeys) { if (!(key in input) || input[key] === undefined) { throw fail('CONTRACT_VALIDATION_FAILED', 'Missing input field: ' + key); } }
 const stepResults = input.stepResults;
 const seamChecks = input.seamChecks;
 const seamFailures = input.seamFailures;
 const baselineDiff = input.baselineDiff;
 function indicatesFailure(value: unknown): boolean {
  if (typeof value === 'string') { const normalized = value.trim().toLowerCase(); return normalized === 'failed' || normalized === 'failure' || normalized === 'fail' || normalized === 'error' || normalized === 'errored' || normalized === 'rejected' || normalized === 'refused'; }
  if (Array.isArray(value)) { return value.some((item) => indicatesFailure(item)); }
  if (isRecord(value)) {
   if (value.passed === false || value.ok === false || value.success === false || value.failed === true || value.hasFailure === true) { return true; }
   const status = value.status ?? value.state ?? value.outcome;
   if (typeof status === 'string') { const normalized = status.trim().toLowerCase(); if (normalized === 'failed' || normalized === 'failure' || normalized === 'fail' || normalized === 'error' || normalized === 'errored' || normalized === 'rejected' || normalized === 'refused') { return true; } }
   if (typeof value.errorCode === 'string' && value.errorCode.length > 0) { return true; }
   if (typeof value.error === 'string' && value.error.length > 0) { return true; }
   if (isRecord(value.error) && Object.keys(value.error).length > 0) { return true; }
   if (Array.isArray(value.error) && value.error.length > 0) { return true; }
   return Object.values(value).some((item) => indicatesFailure(item));
  }
  return false;
 }
 function seamFailuresPresent(): boolean { if (Array.isArray(seamFailures)) { return seamFailures.length > 0; } if (typeof seamFailures === 'string') { return seamFailures.trim().length > 0; } if (isRecord(seamFailures)) { return Object.keys(seamFailures).length > 0; } return seamFailures === true; }
 function baselineIndicatesFailure(): boolean {
  if (baselineDiff === null || baselineDiff === undefined || baselineDiff === false || baselineDiff === '') { return false; }
  if (typeof baselineDiff === 'string') { const text = baselineDiff.trim().toLowerCase(); return text.length > 0 && text !== 'none' && text !== 'no diff' && text !== 'no differences' && text !== 'no difference' && text !== 'equal' && text !== 'matches baseline'; }
  if (Array.isArray(baselineDiff)) { return baselineDiff.length > 0; }
  if (isRecord(baselineDiff)) {
   if (baselineDiff.hasDiff === true || baselineDiff.changed === true || baselineDiff.different === true || baselineDiff.hasFailure === true) { return true; }
   if (Array.isArray(baselineDiff.failures) && baselineDiff.failures.length > 0) { return true; }
   if (Array.isArray(baselineDiff.diffs) && baselineDiff.diffs.length > 0) { return true; }
   if (Array.isArray(baselineDiff.differences) && baselineDiff.differences.length > 0) { return true; }
   if (Array.isArray(baselineDiff.changedFields) && baselineDiff.changedFields.length > 0) { return true; }
   return indicatesFailure(baselineDiff);
  }
  return false;
 }
 const anyFailure = indicatesFailure(stepResults) || indicatesFailure(seamChecks) || seamFailuresPresent() || baselineIndicatesFailure();
 if (!anyFailure) { return { diagnosis: 'noop: all steps passed, seam checks passed, and baseline diff shows no failures' }; }
 const reply = await deps.model({ prompt: 'Summarize root-cause seam and contract findings from the given step results, seam checks, seam failures, and baseline diff. Identify the first failing seam or contract, cite relevant error codes and differing fields, distinguish target load, contract validation, seam check, and baseline comparison causes, and recommend the smallest fix. Return only a diagnosis summary.', facts: { stepResults, seamChecks, seamFailures, baselineDiff } });
 if (!isRecord(reply)) { throw fail('DIAGNOSIS_FAILED', 'Model reply for diagnosis was not an object'); }
 const diagnosis = reply.diagnosis;
 const usable = (typeof diagnosis === 'string' && diagnosis.trim().length > 0) || (isRecord(diagnosis) && Object.keys(diagnosis).length > 0) || (Array.isArray(diagnosis) && diagnosis.length > 0);
 if (!usable) { throw fail('DIAGNOSIS_FAILED', 'Model reply for diagnosis missing a usable diagnosis field'); }
 return { diagnosis };
}