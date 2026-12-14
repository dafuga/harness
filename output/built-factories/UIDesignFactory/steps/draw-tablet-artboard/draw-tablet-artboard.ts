export async function executeDrawTabletArtboard(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input must be an object');
  }
  const desktopArtboard = input['desktop-artboard'];
  const desktopHtml = input['desktop-html'];
  const loadedAssets = input['loaded-assets'];
  if (typeof desktopArtboard !== 'string' || desktopArtboard.trim().length === 0) {
    fail('INVALID_REQUEST', 'desktop-artboard must be a non-empty string');
  }
  if (typeof desktopHtml !== 'string' || desktopHtml.trim().length === 0) {
    fail('INVALID_REQUEST', 'desktop-html must be a non-empty string');
  }
  if (!loadedAssets || typeof loadedAssets !== 'object' || Array.isArray(loadedAssets)) {
    fail('INVALID_REQUEST', 'loaded-assets must be an object');
  }
  const assetsObj = loadedAssets as Record<string, unknown>;
  if (Object.keys(assetsObj).length === 0) {
    fail('INVALID_REQUEST', 'loaded-assets must not be empty');
  }
  if (!deps || typeof deps !== 'object' || typeof deps.model !== 'function') {
    fail('INVALID_REQUEST', 'deps.model must be a function');
  }
  const pageName = typeof assetsObj['page-name'] === 'string' ? assetsObj['page-name'] : 'target page';
  const canvasName = typeof assetsObj['canvas-name'] === 'string' ? assetsObj['canvas-name'] : 'target canvas';
  const prompt = `Draw the tablet artboard (768x1024) for page "${pageName}" on canvas "${canvasName}", inheriting desktop-html content, colour tokens, and shared shell from loaded-assets. Adapt the desktop layout cleanly to tablet width without horizontal overflow. Return tablet-artboard (concise layout description) and tablet-html (complete standalone HTML document inheriting desktop content and tokens).`;
  const facts: Record<string, unknown> = {
    'desktop-artboard': desktopArtboard,
    'desktop-html': desktopHtml,
    'loaded-assets': loadedAssets
  };
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt: prompt, facts: facts });
  } catch (e) {
    throw e;
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    fail('SELF_CHECK_NOT_CLEAN', 'model reply must be an object');
  }
  const replyObj = reply as Record<string, unknown>;
  if (replyObj['refused'] === true || replyObj['error'] !== undefined || replyObj['status'] === 'refused') {
    fail('SELF_CHECK_NOT_CLEAN', 'model reply indicates refusal');
  }
  const tabletArtboard = replyObj['tablet-artboard'];
  const tabletHtml = replyObj['tablet-html'];
  if (typeof tabletArtboard !== 'string' || tabletArtboard.trim().length === 0) {
    fail('SELF_CHECK_NOT_CLEAN', 'tablet-artboard must be a non-empty string in model reply');
  }
  if (typeof tabletHtml !== 'string' || tabletHtml.trim().length === 0) {
    fail('SELF_CHECK_NOT_CLEAN', 'tablet-html must be a non-empty string in model reply');
  }
  return {
    'tablet-artboard': tabletArtboard,
    'tablet-html': tabletHtml
  };
}
