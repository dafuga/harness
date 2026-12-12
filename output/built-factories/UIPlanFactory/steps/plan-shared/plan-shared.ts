export async function executePlanShared(input: Record<string, unknown>, deps: { 'ai.call': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const outputKey = 'plan-shared output: shared components';
  const inferKey = 'infer-data output';
  const planKey = 'plan-sections output';
  const libraryKey = 'shared library index';
  function makeError(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  function hasValue(value: unknown): boolean {
    if (value === undefined || value === null) { return false; }
    if (typeof value === 'string') { return value.trim().length > 0; }
    if (Array.isArray(value)) { return value.length > 0; }
    if (typeof value === 'object') { return Object.keys(value as Record<string, unknown>).length > 0; }
    return true;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw makeError('INVALID_INPUT', 'Input must be an object with infer-data output, plan-sections output, and shared library index.');
  }
  const inferData = input[inferKey];
  const planSections = input[planKey];
  const sharedLibrary = input[libraryKey];
  if (!hasValue(inferData) || !hasValue(planSections) || !hasValue(sharedLibrary)) {
    throw makeError('INVALID_INPUT', 'Input must contain non-empty infer-data output, plan-sections output, and shared library index.');
  }
  if (!deps || typeof deps.model !== 'function') {
    throw makeError('INVALID_INPUT', 'deps.model must be a function.');
  }
  const facts: Record<string, unknown> = {};
  facts[inferKey] = inferData;
  facts[planKey] = planSections;
  facts[libraryKey] = sharedLibrary;
  const prompt = 'Identify shared components compared with the shared library using infer-data output and plan-sections output. Find candidate components used across sections, compare each candidate with the shared library index, and keep only components that already exist in the shared library. Return exactly one key named plan-shared output: shared components whose value is a non-empty array of objects naming each shared component, its shared library entry, and the sections that use it. Include name, componentName, content describing the component and sharedDependencies (an array of exact shared names). Use the repository-relative .svelte path only when known from the index. Preserve supplied test, rows and hash.';
  const reply = await deps.model({ prompt, facts });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('AI_VALIDATION_FAILED', 'Model reply must be an object containing plan-shared output: shared components.');
  }
  const outputValue = (reply as Record<string, unknown>)[outputKey];
  if (!hasValue(outputValue)) {
    throw makeError('AI_VALIDATION_FAILED', 'Model reply must contain a non-empty plan-shared output: shared components value.');
  }
  if (typeof outputValue === 'string' && outputValue.toLowerCase().indexOf('placeholder') !== -1) {
    throw makeError('AI_VALIDATION_FAILED', 'Model reply must contain realistic shared components, not placeholder text.');
  }
  const result: Record<string, unknown> = {};
  result[outputKey] = outputValue;
  return result;
}
