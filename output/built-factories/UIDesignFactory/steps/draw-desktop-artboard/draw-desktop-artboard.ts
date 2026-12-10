export async function executeDrawDesktopArtboard(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string) => { const err = new Error(message) as Error & { code: string }; err.code = code; return err; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) { throw makeError('INVALID_REQUEST', 'input must be an object'); }
  const loadedAssets = input['loaded-assets'];
  const reviewFeedback = input['review-feedback'];
  const previousCommit = input['previous-commit'];
  const validatedRequest = input['validated-request'];
  if (!loadedAssets || typeof loadedAssets !== 'object' || Array.isArray(loadedAssets)) { throw makeError('INVALID_REQUEST', 'loaded-assets must be an object'); }
  const loadedRecord = loadedAssets as Record<string, unknown>;
  if (typeof loadedRecord['page-name'] !== 'string' || (loadedRecord['page-name'] as string).length === 0) { throw makeError('INVALID_REQUEST', 'loaded-assets page-name must be a non-empty string'); }
  if (typeof loadedRecord['canvas-name'] !== 'string' || (loadedRecord['canvas-name'] as string).length === 0) { throw makeError('INVALID_REQUEST', 'loaded-assets canvas-name must be a non-empty string'); }
  if (typeof reviewFeedback !== 'string') { throw makeError('INVALID_REQUEST', 'review-feedback must be a string'); }
  if (typeof previousCommit !== 'string') { throw makeError('INVALID_REQUEST', 'previous-commit must be a string'); }
  if (!validatedRequest || typeof validatedRequest !== 'object' || Array.isArray(validatedRequest)) { throw makeError('INVALID_REQUEST', 'validated-request must be an object'); }
  const validatedRecord = validatedRequest as Record<string, unknown>;
  if (typeof validatedRecord['page-name'] !== 'string' || (validatedRecord['page-name'] as string).length === 0) { throw makeError('INVALID_REQUEST', 'validated-request page-name must be a non-empty string'); }
  if (typeof validatedRecord['canvas-name'] !== 'string' || (validatedRecord['canvas-name'] as string).length === 0) { throw makeError('INVALID_REQUEST', 'validated-request canvas-name must be a non-empty string'); }
  if (!deps || typeof deps.model !== 'function') { throw makeError('INVALID_REQUEST', 'deps.model must be a function'); }
  const prompt = 'Draw the desktop artboard first for the desktop-home canvas (up to 3 tries with validation feedback, 15m call timeout), or re-render shared shell only when --shell-only is set. Use the facts to produce desktop-artboard and desktop-html. Address review feedback about header nav overlap, CTA contrast, and pricing cards in a 3-column grid.';
  const facts: Record<string, unknown> = { 'loaded-assets': loadedAssets, 'review-feedback': reviewFeedback, 'previous-commit': previousCommit, 'validated-request': validatedRequest };
  const reply = await deps.model({ prompt: prompt, facts: facts });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) { throw makeError('INVALID_REQUEST', 'model reply must be an object'); }
  if (reply['refused'] === true) { throw makeError('PAID_CALL_REFUSED_IN_MOCK', 'model refused the action'); }
  if (typeof reply['error'] === 'string' && (reply['error'] as string).length > 0) { throw makeError(reply['error'] as string, reply['error'] as string); }
  const desktopArtboard = reply['desktop-artboard'];
  const desktopHtml = reply['desktop-html'];
  const isValidOutput = (value: unknown) => { if (typeof value === 'string') { return value.length > 0; } if (value && typeof value === 'object') { return Array.isArray(value) ? value.length > 0 : Object.keys(value as Record<string, unknown>).length > 0; } return false; };
  if (!isValidOutput(desktopArtboard)) { throw makeError('INVALID_REQUEST', 'model reply missing desktop-artboard'); }
  if (!isValidOutput(desktopHtml)) { throw makeError('INVALID_REQUEST', 'model reply missing desktop-html'); }
  return { 'desktop-artboard': desktopArtboard, 'desktop-html': desktopHtml };
}