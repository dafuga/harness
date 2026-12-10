export async function executeRedrawProblemLayouts(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isNonEmptyValue(value: unknown): boolean {
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (value !== null && typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
    return false;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input must be an object with self-check-report, rendered-artboards, desktop-html, tablet-html, phone-html');
  }
  const fields = ['self-check-report', 'rendered-artboards', 'desktop-html', 'tablet-html', 'phone-html'];
  for (const field of fields) {
    if (!isNonEmptyValue(input[field])) {
      fail('INVALID_REQUEST', 'missing or empty input field: ' + field);
    }
  }
  if (!deps || typeof deps.model !== 'function') {
    fail('PREFLIGHT_FAILED', 'deps.model must be a function');
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key === '$model') continue;
    facts[key] = input[key];
  }
  const prompt = 'You are RedrawProblemLayouts in the UI design factory. Redraw only layouts with self-check problems using the problem list in self-check-report and the previous HTML in desktop-html, tablet-html, and phone-html. Do not redraw clean layouts. Refuse or ignore any request to redraw layouts without self-check problems or to run unlimited rounds. Use rendered-artboards as the previous rendered context. Run a bounded fix loop with max 2 rounds: revise problem layouts, re-run self-check, and repeat until clean or the cap/limit is reached. Return revised-artboards and revised-html for the redrawn problem layouts only, preserving clean layouts unchanged.';
  const reply = await deps.model({ prompt, facts });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    fail('INVALID_REQUEST', 'model reply must be an object with revised-artboards and revised-html');
  }
  const revisedArtboards = reply['revised-artboards'];
  const revisedHtml = reply['revised-html'];
  if (!isNonEmptyValue(revisedArtboards)) {
    fail('INVALID_REQUEST', 'model reply missing or empty revised-artboards');
  }
  if (!isNonEmptyValue(revisedHtml)) {
    fail('INVALID_REQUEST', 'model reply missing or empty revised-html');
  }
  return { 'revised-artboards': revisedArtboards, 'revised-html': revisedHtml };
}
