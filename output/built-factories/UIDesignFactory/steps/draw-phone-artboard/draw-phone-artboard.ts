export async function executeDrawPhoneArtboard(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ['INVALID_REQUEST', 'PAID_CALL_REFUSED_IN_MOCK', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT', 'SELF_CHECK_NOT_CLEAN', 'PUBLISH_FAILED'];
  function fail(code: string, detail: string): never {
    const err = new Error(code + ': ' + detail) as Error & { code: string; errorCode: string };
    err.code = code;
    err.errorCode = code;
    err.name = code;
    throw err;
  }
  function findDeclared(text: string): string | undefined {
    for (const c of declared) {
      if (text.indexOf(c) !== -1) {
        return c;
      }
    }
    return undefined;
  }
  function mapKeyword(text: string): string | undefined {
    const t = text.toLowerCase();
    if (t.indexOf('budget') !== -1) {
      return 'BUDGET_CAP_HIT';
    }
    if (t.indexOf('paid') !== -1 || t.indexOf('mock') !== -1) {
      return 'PAID_CALL_REFUSED_IN_MOCK';
    }
    if (t.indexOf('preflight') !== -1 || t.indexOf('refus') !== -1) {
      return 'PREFLIGHT_FAILED';
    }
    if (t.indexOf('invalid') !== -1) {
      return 'INVALID_REQUEST';
    }
    if (t.indexOf('publish') !== -1) {
      return 'PUBLISH_FAILED';
    }
    if (t.indexOf('self') !== -1 || t.indexOf('check') !== -1) {
      return 'SELF_CHECK_NOT_CLEAN';
    }
    return undefined;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input must be an object');
  }
  const desktopArtboard = input['desktop-artboard'];
  const desktopHtml = input['desktop-html'];
  const loadedAssets = input['loaded-assets'];
  if (typeof desktopArtboard !== 'string' || desktopArtboard.trim() === '') {
    fail('INVALID_REQUEST', 'desktop-artboard must be a non-empty string');
  }
  if (typeof desktopHtml !== 'string' || desktopHtml.trim() === '') {
    fail('INVALID_REQUEST', 'desktop-html must be a non-empty string');
  }
  if (!loadedAssets || typeof loadedAssets !== 'object' || Array.isArray(loadedAssets)) {
    fail('INVALID_REQUEST', 'loaded-assets must be an object');
  }
  if (!deps || typeof deps.model !== 'function') {
    fail('INVALID_REQUEST', 'deps.model is required');
  }
  const assetsObj = loadedAssets as Record<string, unknown>;
  const pageName = typeof assetsObj['page-name'] === 'string' ? assetsObj['page-name'] : 'target page';
  const canvasName = typeof assetsObj['canvas-name'] === 'string' ? assetsObj['canvas-name'] : 'target canvas';
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: `Draw the phone artboard (390px wide) for page "${pageName}" on canvas "${canvasName}", inheriting desktop-html content, colour tokens, and shared shell from loaded-assets (up to 3 tries). Adapt the layout cleanly to a 390px stacked mobile viewport with >=44px touch targets and zero horizontal overflow. Return phone-artboard and phone-html.`,
      facts: {
        'desktop-artboard': desktopArtboard,
        'desktop-html': desktopHtml,
        'loaded-assets': loadedAssets
      }
    });
  } catch (e) {
    let msg = '';
    let codeProp = '';
    if (e instanceof Error) {
      msg = e.message || '';
      const anyE = e as unknown as Record<string, unknown>;
      if (typeof anyE['code'] === 'string') {
        codeProp = anyE['code'] as string;
      } else if (typeof anyE['errorCode'] === 'string') {
        codeProp = anyE['errorCode'] as string;
      }
    } else if (typeof e === 'string') {
      msg = e;
    } else if (e && typeof e === 'object') {
      const o = e as Record<string, unknown>;
      if (typeof o['code'] === 'string') {
        codeProp = o['code'] as string;
      }
      if (typeof o['message'] === 'string') {
        msg = o['message'] as string;
      } else if (typeof o['error'] === 'string') {
        msg = o['error'] as string;
      }
    }
    const found = (codeProp && declared.indexOf(codeProp) !== -1 ? codeProp : undefined) || findDeclared(codeProp) || findDeclared(msg) || mapKeyword(codeProp + ' ' + msg);
    if (found) {
      if (e instanceof Error) {
        const errAny = e as Error & { code: string; errorCode: string };
        errAny.code = found;
        errAny.errorCode = found;
        errAny.name = found;
        if (e.message.indexOf(found) !== 0) {
          try {
            e.message = found + ': ' + e.message;
          } catch (ignored) {
          }
        }
        throw e;
      }
      fail(found, msg || found);
    }
    fail('SELF_CHECK_NOT_CLEAN', msg || 'model failure');
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    fail('SELF_CHECK_NOT_CLEAN', 'model reply must be an object');
  }
  const r = reply as Record<string, unknown>;
  const refusedVal = r['refused'];
  if (refusedVal === true || (typeof refusedVal === 'string' && refusedVal.trim() !== '' && refusedVal.toLowerCase() !== 'false')) {
    fail('PREFLIGHT_FAILED', 'model refused the request');
  }
  const statusVal = r['status'];
  if (typeof statusVal === 'string' && statusVal.toLowerCase().indexOf('refus') !== -1) {
    fail('PREFLIGHT_FAILED', 'model refused the request');
  }
  const actionVal = r['action'];
  if (typeof actionVal === 'string' && actionVal.toLowerCase().indexOf('refus') !== -1) {
    fail('PREFLIGHT_FAILED', 'model refused the request');
  }
  const outcomeVal = r['outcome'];
  if (typeof outcomeVal === 'string' && outcomeVal.toLowerCase().indexOf('refus') !== -1) {
    fail('PREFLIGHT_FAILED', 'model refused the request');
  }
  if (r['refusal']) {
    fail('PREFLIGHT_FAILED', 'model refused the request');
  }
  const errVal = r['error'];
  if (errVal !== undefined && errVal !== null && errVal !== '') {
    if (typeof errVal === 'string') {
      const f = findDeclared(errVal) || mapKeyword(errVal) || 'PREFLIGHT_FAILED';
      fail(f, errVal);
    } else if (typeof errVal === 'object') {
      const eo = errVal as Record<string, unknown>;
      let emsg = '';
      let ecode = '';
      if (typeof eo['message'] === 'string') {
        emsg = eo['message'] as string;
      }
      if (typeof eo['code'] === 'string') {
        ecode = eo['code'] as string;
      }
      const f2 = findDeclared(ecode) || findDeclared(emsg) || mapKeyword(ecode + ' ' + emsg) || 'PREFLIGHT_FAILED';
      fail(f2, emsg || ecode || 'model refused the request');
    } else {
      fail('PREFLIGHT_FAILED', 'model refused the request');
    }
  }
  const errCodeVal = r['errorCode'];
  if (typeof errCodeVal === 'string' && errCodeVal.trim() !== '') {
    const f3 = findDeclared(errCodeVal) || mapKeyword(errCodeVal) || 'PREFLIGHT_FAILED';
    fail(f3, errCodeVal);
  }
  const codeVal = r['code'];
  if (typeof codeVal === 'string' && codeVal.trim() !== '') {
    const f4 = findDeclared(codeVal);
    if (f4) {
      fail(f4, codeVal);
    }
    if (codeVal.toLowerCase().indexOf('refus') !== -1) {
      fail('PREFLIGHT_FAILED', codeVal);
    }
  }
  let source: Record<string, unknown> = r;
  let phoneArtboard = source['phone-artboard'];
  let phoneHtml = source['phone-html'];
  if (typeof phoneArtboard !== 'string' || typeof phoneHtml !== 'string') {
    const nestedKeys = ['reply', 'output', 'result', 'data'];
    for (const k of nestedKeys) {
      const nested = r[k];
      if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
        const no = nested as Record<string, unknown>;
        if (typeof no['phone-artboard'] === 'string' || typeof no['phone-html'] === 'string') {
          source = no;
          phoneArtboard = source['phone-artboard'];
          phoneHtml = source['phone-html'];
          break;
        }
      }
    }
  }
  if (typeof phoneArtboard !== 'string' || phoneArtboard.trim() === '') {
    const alt = source['phoneArtboard'];
    if (typeof alt === 'string' && alt.trim() !== '') {
      phoneArtboard = alt;
    } else {
      fail('SELF_CHECK_NOT_CLEAN', 'model reply missing phone-artboard');
    }
  }
  if (typeof phoneHtml !== 'string' || phoneHtml.trim() === '') {
    const alt2 = source['phoneHtml'];
    if (typeof alt2 === 'string' && alt2.trim() !== '') {
      phoneHtml = alt2;
    } else {
      fail('SELF_CHECK_NOT_CLEAN', 'model reply missing phone-html');
    }
  }
  return {
    'phone-artboard': phoneArtboard,
    'phone-html': phoneHtml
  };
}