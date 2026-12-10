export async function executeResolveFeedbackAndLoadAssets(input: Record<string, unknown>, deps: { playwright: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    return e;
  };
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const lower = (v: unknown): string => typeof v === 'string' ? v.trim().toLowerCase() : '';
  const pick = (sources: Array<Record<string, unknown> | null | undefined>, keys: string[]): { found: boolean; value: unknown } => {
    for (const src of sources) {
      if (!isObj(src)) continue;
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined) return { found: true, value: src[k] };
      }
    }
    return { found: false, value: undefined };
  };
  const propagate = (e: unknown): Error & { code: string } => {
    if (e instanceof Error) {
      const c = (e as Error & { code?: unknown }).code;
      if (typeof c === 'string' && c.length > 0) return e as Error & { code: string };
      return makeError('INVALID_REQUEST', e.message || 'Outside action failed');
    }
    if (typeof e === 'string' && e.length > 0) {
      const known = ['INVALID_REQUEST', 'PAID_CALL_REFUSED_IN_MOCK', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT'];
      return makeError(known.includes(e) ? e : 'INVALID_REQUEST', e);
    }
    return makeError('INVALID_REQUEST', 'Outside action failed');
  };
  if (!isObj(input)) throw makeError('INVALID_REQUEST', 'Input must be an object');
  const prePick = pick([input], ['preflight-result', 'preflightResult', 'preflight_result']);
  const trackerPick = pick([input], ['tracker-item', 'trackerItem', 'tracker_item']);
  if (!prePick.found || prePick.value === null || prePick.value === undefined) throw makeError('INVALID_REQUEST', 'Missing preflight-result');
  if (!trackerPick.found || trackerPick.value === null || trackerPick.value === undefined) throw makeError('INVALID_REQUEST', 'Missing tracker-item');
  const trackerRaw: unknown = trackerPick.value;
  if (typeof trackerRaw === 'string' && trackerRaw.trim().length === 0) throw makeError('INVALID_REQUEST', 'Invalid tracker-item');
  if (typeof trackerRaw !== 'string' && !isObj(trackerRaw)) throw makeError('INVALID_REQUEST', 'Invalid tracker-item');
  if (isObj(trackerRaw) && Object.keys(trackerRaw).length === 0) throw makeError('INVALID_REQUEST', 'Invalid tracker-item');
  const preRaw: unknown = prePick.value;
  if (typeof preRaw === 'string') {
    const s = lower(preRaw);
    if (s.includes('budget')) throw makeError('BUDGET_CAP_HIT', 'Budget cap hit in preflight');
    if (s.includes('fail') || s === 'error') throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
    throw makeError('INVALID_REQUEST', 'Invalid preflight-result');
  }
  if (!isObj(preRaw)) throw makeError('INVALID_REQUEST', 'Invalid preflight-result');
  const pre: Record<string, unknown> = preRaw;
  const budgetObjRaw: Record<string, unknown> | null = isObj(pre.budget) ? pre.budget : null;
  const budgetFlagKeys = ['budgetCapHit', 'budget_cap_hit', 'budgetCapExceeded', 'budgetExceeded', 'budget_cap_exceeded', 'capHit', 'overBudget', 'isOverBudget', 'budgetHit'];
  const budgetSources: Array<Record<string, unknown> | null> = [pre, budgetObjRaw, input];
  for (const src of budgetSources) {
    if (!src) continue;
    for (const k of budgetFlagKeys) if (src[k] === true) throw makeError('BUDGET_CAP_HIT', 'Budget cap hit');
  }
  if (budgetObjRaw) {
    const spent = pick([budgetObjRaw], ['spent', 'used', 'totalSpent', 'spend', 'cost', 'totalCost', 'currentSpend']);
    const cap = pick([budgetObjRaw], ['cap', 'limit', 'max', 'budgetCap', 'ceiling', 'maximum']);
    if (spent.found && cap.found && typeof spent.value === 'number' && typeof cap.value === 'number' && cap.value > 0 && spent.value >= cap.value) throw makeError('BUDGET_CAP_HIT', 'Budget cap hit');
  }
  const preSpent = pick([pre], ['budgetSpent', 'spentAmount']);
  const preCap = pick([pre], ['budgetCap', 'budgetLimit', 'capUsd', 'budgetUsd']);
  if (preSpent.found && preCap.found && typeof preSpent.value === 'number' && typeof preCap.value === 'number' && preCap.value > 0 && preSpent.value >= preCap.value) throw makeError('BUDGET_CAP_HIT', 'Budget cap hit');
  const statusPick = pick([pre, budgetObjRaw], ['status', 'state', 'outcome', 'result', 'preflightStatus']);
  if (statusPick.found && typeof statusPick.value === 'string') {
    const s = statusPick.value.toLowerCase();
    if (s.includes('budget')) throw makeError('BUDGET_CAP_HIT', 'Budget cap hit in preflight');
  }
  for (const k of ['ok', 'success', 'passed', 'succeeded']) {
    if (pre[k] === false) throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
  }
  for (const k of ['failed', 'preflightFailed', 'hasFailed', 'isFailed']) {
    if (pre[k] === true) throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
  }
  if (Array.isArray(pre.errors) && pre.errors.length > 0) throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
  if (pre.error !== undefined && pre.error !== null && pre.error !== '' && pre.error !== false) throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
  if (statusPick.found && typeof statusPick.value === 'string') {
    const s = statusPick.value.trim().toLowerCase();
    if (s.includes('fail') || s === 'error' || s === 'rejected' || s === 'preflight_failed' || s === 'preflight-failed') throw makeError('PREFLIGHT_FAILED', 'Preflight failed');
  }
  const hasPaid = (obj: unknown): boolean => {
    if (!isObj(obj)) return false;
    for (const entry of Object.entries(obj)) {
      const lk = entry[0].toLowerCase();
      const v = entry[1];
      if (lk.includes('paid') && (v === true || v === 1)) return true;
      if (lk.includes('paid') && typeof v === 'string') {
        const lv = v.toLowerCase();
        if (lv === 'true' || lv === 'paid' || lv === 'yes') return true;
      }
      if (lk.includes('billable') && v === true) return true;
      if ((lk === 'livemode' || lk === 'realcall' || lk === 'livecall' || lk === 'userealcall' || lk === 'uselivecall') && v === true) return true;
      if ((lk === 'mode' || lk === 'callmode' || lk === 'executionmode' || lk === 'runmode') && typeof v === 'string' && v.toLowerCase().includes('paid')) return true;
    }
    return false;
  };
  if (hasPaid(input) || hasPaid(pre) || hasPaid(trackerRaw) || hasPaid(budgetObjRaw)) throw makeError('PAID_CALL_REFUSED_IN_MOCK', 'Paid call refused in mock mode');
  if (!isObj(deps) || typeof deps.tracker !== 'function' || typeof deps.playwright !== 'function') throw makeError('INVALID_REQUEST', 'Missing deps');
  const assetsObj: Record<string, unknown> | null = isObj(pre.assets) ? pre.assets : null;
  const sources: Array<Record<string, unknown> | null> = [pre, assetsObj];
  const getAsset = (keys: string[], allowArray: boolean): unknown => {
    const p = pick(sources, keys);
    if (!p.found || p.value === null || p.value === undefined) return undefined;
    const v = p.value;
    if (typeof v === 'string') return v.trim().length === 0 ? undefined : v;
    if (isObj(v)) return Object.keys(v).length === 0 ? undefined : v;
    if (Array.isArray(v)) {
      if (!allowArray) throw makeError('INVALID_REQUEST', 'Malformed asset field');
      for (const el of v) {
        if (typeof el !== 'string' && !isObj(el)) throw makeError('INVALID_REQUEST', 'Malformed reference asset');
      }
      return v;
    }
    throw makeError('INVALID_REQUEST', 'Malformed asset field');
  };
  const brief = getAsset(['brief', 'briefPath', 'brief-path', 'briefContent', 'brief-content'], false);
  const referenceRaw = getAsset(['referencePngs', 'reference-pngs', 'referenceImages', 'reference-images', 'referencePng', 'references', 'reference', 'refPngs', 'pngs'], true);
  const sharedShell = getAsset(['sharedShell', 'shared-shell', 'shellHtml', 'sharedShellHtml', 'sharedShellPath', 'shellPath', 'shell'], false);
  const existingHtml = getAsset(['existingHtml', 'existing-html', 'existingHTML', 'currentHtml', 'htmlContent', 'pageHtml', 'existingPageHtml', 'html'], false);
  const referencePngs: unknown[] = referenceRaw === undefined ? [] : Array.isArray(referenceRaw) ? referenceRaw : [referenceRaw];
  if (brief === undefined && sharedShell === undefined && existingHtml === undefined && referencePngs.length === 0) throw makeError('INVALID_REQUEST', 'Missing loaded assets in preflight-result');
  let itemForTracker: unknown;
  if (typeof trackerRaw === 'string') {
    itemForTracker = trackerRaw.trim();
  } else if (isObj(trackerRaw)) {
    const idPick = pick([trackerRaw], ['id', 'itemId', 'item-id', 'trackerId', 'tracker-id', 'key', 'itemKey', 'identifier', 'item']);
    if (idPick.found) {
      const v = idPick.value;
      if (typeof v === 'string' && v.trim().length > 0) itemForTracker = v.trim();
      else if (typeof v === 'number' && Number.isFinite(v)) itemForTracker = String(v);
      else throw makeError('INVALID_REQUEST', 'Invalid tracker-item identifier');
    } else {
      const alt = pick([trackerRaw], ['title', 'url', 'path', 'link']);
      if (alt.found && typeof alt.value === 'string' && alt.value.trim().length > 0) itemForTracker = alt.value.trim();
      else if (alt.found) throw makeError('INVALID_REQUEST', 'Invalid tracker-item identifier');
      else itemForTracker = trackerRaw;
    }
  } else {
    throw makeError('INVALID_REQUEST', 'Invalid tracker-item');
  }
  if (itemForTracker === undefined || itemForTracker === null || (typeof itemForTracker === 'string' && itemForTracker.length === 0)) throw makeError('INVALID_REQUEST', 'Invalid tracker-item');
  let trackerReply: Record<string, unknown> = {};
  try {
    trackerReply = await deps.tracker('read', { item: itemForTracker });
  } catch (e) {
    throw propagate(e);
  }
  const content = isObj(trackerReply) && typeof trackerReply.content === 'string' ? trackerReply.content : '';
  let reviewFeedback: string | null = null;
  let previousCommit: string | null = null;
  if (content.trim().length > 0) {
    const lines = content.split(String.fromCharCode(10));
    const noFeedback = /no\s+(pinned|review|rework)/i.test(content) && !/feedback\s*:/i.test(content);
    const hashMatch = content.match(/previous[-_ ]commit\s*[:=]\s*([0-9a-fA-F]{7,64})/i) || content.match(/\bcommit\b[^\n0-9a-fA-F]{0,24}([0-9a-fA-F]{7,64})\b/i);
    if (hashMatch && hashMatch[1]) previousCommit = hashMatch[1].trim();
    if (/no\s+previous\s+commit/i.test(content) && !hashMatch) previousCommit = null;
    if (!noFeedback) {
      for (const line of lines) {
        const ll = line.toLowerCase();
        if (ll.includes('feedback')) {
          const idx = line.indexOf(':');
          if (idx >= 0) {
            const after = line.slice(idx + 1).trim();
            if (after.length > 0 && !/^no\b/i.test(after) && !/^none$/i.test(after)) {
              reviewFeedback = after;
              break;
            }
          }
        }
      }
      if (reviewFeedback === null) {
        for (let i = 0; i < lines.length; i++) {
          const ll = lines[i].toLowerCase();
          if (ll.includes('pinned') && ll.includes('feedback') && !ll.includes(':')) {
            for (let j = i + 1; j < lines.length; j++) {
              const nxt = lines[j].trim().replace(/^#+\s*/, '');
              if (nxt.length > 0) {
                reviewFeedback = nxt;
                break;
              }
            }
            if (reviewFeedback !== null) break;
          }
        }
      }
    }
  }
  const assetText = (asset: unknown): string => {
    if (typeof asset === 'string') return asset;
    if (isObj(asset)) {
      const p = pick([asset], ['html', 'content', 'markup', 'body', 'path', 'file', 'filename', 'name']);
      if (p.found && typeof p.value === 'string') return p.value;
      if (p.found && typeof p.value === 'number') return String(p.value);
    }
    return '';
  };
  let html = assetText(existingHtml);
  if (html.trim().length === 0) html = assetText(sharedShell);
  if (html.trim().length === 0) html = '<!doctype html><html><head><title>Shared shell</title></head><body></body></html>';
  const viewportObj: Record<string, unknown> | null = isObj(pre.viewport) ? pre.viewport : null;
  const widthPick = pick([pre, assetsObj, viewportObj], ['width', 'viewportWidth', 'viewport-width']);
  let widthValue: number | undefined;
  if (widthPick.found) {
    if (typeof widthPick.value === 'number' && Number.isFinite(widthPick.value) && widthPick.value > 0) widthValue = Math.round(widthPick.value);
    else if (typeof widthPick.value === 'string' && widthPick.value.trim().length > 0) {
      const n = Number(widthPick.value);
      if (Number.isFinite(n) && n > 0) widthValue = Math.round(n);
    }
  }
  const launchRequest: Record<string, unknown> = { html: html };
  if (widthValue !== undefined) launchRequest.width = widthValue;
  let launchReply: Record<string, unknown> = {};
  try {
    launchReply = await deps.playwright('launch', launchRequest);
  } catch (e) {
    throw propagate(e);
  }
  const png = isObj(launchReply) && typeof launchReply.png === 'string' ? launchReply.png : '';
  const format = isObj(launchReply) && typeof launchReply.format === 'string' && launchReply.format.length > 0 ? launchReply.format : 'png';
  const loadedAssets: Record<string, unknown> = {
    brief: brief === undefined ? null : brief,
    referencePngs: referencePngs,
    sharedShell: sharedShell === undefined ? null : sharedShell,
    existingHtml: existingHtml === undefined ? null : existingHtml
  };
  return {
    'loaded-assets': loadedAssets,
    'review-feedback': reviewFeedback,
    'previous-commit': previousCommit,
    'shared-browser': { launched: true, browser: 'chromium', png: png, format: format }
  };
}