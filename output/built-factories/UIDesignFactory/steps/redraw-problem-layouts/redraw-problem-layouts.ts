export async function executeRedrawProblemLayouts(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedCodes: string[] = ['INVALID_REQUEST', 'PAID_CALL_REFUSED_IN_MOCK', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT', 'SELF_CHECK_NOT_CLEAN'];
  function fail(code: string, message: string): never {
    const finalCode: string = allowedCodes.includes(code) ? code : 'INVALID_REQUEST';
    const err = new Error(finalCode + ': ' + message) as Error & { code: string };
    err.code = finalCode;
    throw err;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input must be an object');
  }
  if (!deps || typeof deps.model !== 'function') {
    fail('PREFLIGHT_FAILED', 'model dependency is missing');
  }
  const report: unknown = input['self-check-report'];
  const rendered: unknown = input['rendered-artboards'];
  const desktopHtml: unknown = input['desktop-html'];
  const tabletHtml: unknown = input['tablet-html'];
  const phoneHtml: unknown = input['phone-html'];
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    fail('INVALID_REQUEST', 'self-check-report must be an object');
  }
  if (!Array.isArray(rendered)) {
    fail('INVALID_REQUEST', 'rendered-artboards must be an array');
  }
  if (typeof desktopHtml !== 'string' || (desktopHtml as string).trim().length === 0) {
    fail('INVALID_REQUEST', 'desktop-html must be a non-empty string');
  }
  if (typeof tabletHtml !== 'string' || (tabletHtml as string).trim().length === 0) {
    fail('INVALID_REQUEST', 'tablet-html must be a non-empty string');
  }
  if (typeof phoneHtml !== 'string' || (phoneHtml as string).trim().length === 0) {
    fail('INVALID_REQUEST', 'phone-html must be a non-empty string');
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') {
      facts[key] = input[key];
    }
  }
  facts['self-check-report'] = report;
  facts['rendered-artboards'] = rendered;
  facts['desktop-html'] = desktopHtml;
  facts['tablet-html'] = tabletHtml;
  facts['phone-html'] = phoneHtml;
  const prompt: string = 'Redraw only layouts with self-check problems using the problem list and previous HTML, then re-run self-check until clean or cap or limit is reached. Bounded fix loop, maximum 2 rounds. Facts contain self-check-report, rendered-artboards, desktop-html, tablet-html, and phone-html. Identify problem layouts from self-check-report, redraw only those layouts, keep passing layouts unchanged, and verify the revised result. Return revised-artboards as an array of revised artboard objects and revised-html as a full revised HTML string. If self-check is still not clean after 2 rounds, return status not-clean with error SELF_CHECK_NOT_CLEAN instead of revised layouts. Do not redraw layouts that passed self-check.';
  let rawReply: unknown = undefined;
  try {
    rawReply = await deps.model({ prompt: prompt, facts: facts });
  } catch (caught) {
    if (caught instanceof Error) {
      const typed = caught as Error & { code?: string };
      if (typeof typed.code !== 'string' || typed.code.length === 0) {
        for (const code of allowedCodes) {
          if (caught.message.includes(code)) {
            typed.code = code;
            break;
          }
        }
      }
      throw caught;
    }
    const message: string = String(caught);
    const wrapped = new Error(message.length > 0 ? message : 'INVALID_REQUEST: model failed') as Error & { code: string };
    wrapped.code = 'INVALID_REQUEST';
    for (const code of allowedCodes) {
      if (message.includes(code)) {
        wrapped.code = code;
        break;
      }
    }
    throw wrapped;
  }
  if (!rawReply || typeof rawReply !== 'object' || Array.isArray(rawReply)) {
    fail('INVALID_REQUEST', 'model reply must be an object');
  }
  const reply: Record<string, unknown> = rawReply as Record<string, unknown>;
  const replyError: unknown = reply['error'];
  if (typeof replyError === 'string' && replyError.trim().length > 0) {
    const code: string = replyError.trim();
    if (allowedCodes.includes(code)) {
      fail(code, 'model returned an error');
    }
    fail('PREFLIGHT_FAILED', 'model returned an error');
  }
  if (reply['refused'] === true) {
    fail('PREFLIGHT_FAILED', 'model refused the redraw');
  }
  const statusRaw: unknown = reply['status'];
  if (typeof statusRaw === 'string') {
    const status: string = statusRaw.trim().toLowerCase();
    if (status === 'refused' || status === 'error' || status === 'failed' || status === 'failure') {
      fail('PREFLIGHT_FAILED', 'model refused the redraw');
    }
    if (status === 'not-clean' || status === 'not_clean' || status === 'unclean' || status === 'self-check-not-clean') {
      fail('SELF_CHECK_NOT_CLEAN', 'self-check still reports problems after the bounded fix loop');
    }
  }
  let source: Record<string, unknown> = reply;
  if (source['revised-artboards'] === undefined && source['revised-html'] === undefined && source['revisedArtboards'] === undefined && source['revisedHtml'] === undefined) {
    const nested: unknown = source['output'] !== undefined ? source['output'] : source['result'] !== undefined ? source['result'] : source['data'];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      source = nested as Record<string, unknown>;
    }
  }
  let revisedArtboards: unknown = source['revised-artboards'];
  if (revisedArtboards === undefined) {
    revisedArtboards = source['revisedArtboards'];
  }
  if (revisedArtboards === undefined) {
    revisedArtboards = source['revised_artboards'];
  }
  let revisedHtml: unknown = source['revised-html'];
  if (revisedHtml === undefined) {
    revisedHtml = source['revisedHtml'];
  }
  if (revisedHtml === undefined) {
    revisedHtml = source['revised_html'];
  }
  if (!Array.isArray(revisedArtboards)) {
    fail('INVALID_REQUEST', 'revised-artboards must be an array');
  }
  let htmlOk: boolean = false;
  if (typeof revisedHtml === 'string') {
    if (revisedHtml.trim().length > 0 && revisedHtml.indexOf('<') >= 0 && revisedHtml.indexOf('>') > revisedHtml.indexOf('<')) {
      htmlOk = true;
    }
  } else if (Array.isArray(revisedHtml)) {
    for (const item of revisedHtml) {
      if (typeof item === 'string' && item.trim().length > 0 && item.indexOf('<') >= 0) {
        htmlOk = true;
        break;
      }
    }
  } else if (revisedHtml && typeof revisedHtml === 'object') {
    const values: unknown[] = Object.values(revisedHtml as Record<string, unknown>);
    for (const value of values) {
      if (typeof value === 'string' && value.trim().length > 0 && value.indexOf('<') >= 0) {
        htmlOk = true;
        break;
      }
    }
  }
  if (!htmlOk) {
    fail('INVALID_REQUEST', 'revised-html must be a non-empty HTML value');
  }
  return { 'revised-artboards': revisedArtboards, 'revised-html': revisedHtml };
}
