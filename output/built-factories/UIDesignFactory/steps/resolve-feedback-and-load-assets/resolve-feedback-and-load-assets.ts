function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRec(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function asStr(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t === '' ? undefined : t;
}
function pickStr(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const s = asStr(obj[k]);
    if (s !== undefined) return s;
  }
  return undefined;
}
function esc(s: string): string {
  return s.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;');
}
function fromDeps(e: unknown): never {
  if (e instanceof Error) {
    const c = (e as Error & { code?: unknown }).code;
    if (typeof c === 'string' && c !== '') throw e;
    const w = new Error(e.message) as Error & { code: string };
    w.code = 'INVALID_REQUEST';
    throw w;
  }
  return fail('INVALID_REQUEST', 'outside action failed');
}
function collectStrings(v: unknown, depth: number, out: string[]): void {
  if (depth > 4 || out.length > 200) return;
  if (typeof v === 'string') { out.push(v); return; }
  if (Array.isArray(v)) { for (const item of v) collectStrings(item, depth + 1, out); return; }
  if (isRec(v)) { for (const k of Object.keys(v)) collectStrings(v[k], depth + 1, out); }
}
function uniquePush(list: string[], value: string): void {
  const t = value.trim();
  if (t !== '' && list.indexOf(t) < 0) list.push(t);
}
function pathTokens(text: string): string[] {
  const out: string[] = [];
  const re = new RegExp('[A-Za-z0-9._/-]+[.](png|html|md)', 'gi');
  let m = re.exec(text);
  while (m !== null) { uniquePush(out, m[0]); m = re.exec(text); }
  return out;
}
function labeledToken(text: string, labels: string[]): string | undefined {
  const low = text.toLowerCase();
  const nl = String.fromCharCode(10);
  for (const label of labels) {
    let idx = low.indexOf(label);
    while (idx >= 0) {
      const rest = text.slice(idx + label.length);
      const cut = rest.indexOf(nl);
      const line = cut >= 0 ? rest.slice(0, cut) : rest;
      const toks = pathTokens(line);
      if (toks.length > 0) return toks[0];
      idx = low.indexOf(label, idx + label.length);
    }
  }
  return undefined;
}
export async function executeResolveFeedbackAndLoadAssets(input: Record<string, unknown>, deps: { playwright: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const NL = String.fromCharCode(10);
  if (!isRec(input)) return fail('INVALID_REQUEST', 'input is needed');
  const preRaw = input['preflight-result'] !== undefined ? input['preflight-result'] : input['preflightResult'];
  const trackRaw = input['tracker-item'] !== undefined ? input['tracker-item'] : input['trackerItem'];
  if (trackRaw === undefined || trackRaw === null || (typeof trackRaw === 'string' && asStr(trackRaw) === undefined) || (isRec(trackRaw) && Object.keys(trackRaw).length === 0)) return fail('INVALID_REQUEST', 'tracker-item is needed');
  if (!isRec(preRaw)) return fail('INVALID_REQUEST', 'preflight-result is needed');
  const pre = preRaw;
  if (pre['preflight-passed'] === false || pre['preflightPassed'] === false || pre['passed'] === false) return fail('PREFLIGHT_FAILED', 'preflight failed');
  for (const k of ['duplicate-check', 'pairing-check', 'inventory-check']) {
    const cv = asStr(pre[k]);
    if (cv !== undefined && (cv.toLowerCase() === 'failed' || cv.toLowerCase() === 'fail' || cv.toLowerCase() === 'error')) return fail('PREFLIGHT_FAILED', 'preflight check failed');
  }
  if (pre['inventory-checked'] === false) return fail('PREFLIGHT_FAILED', 'inventory check failed');
  const statusStr = pickStr(pre, ['status', 'result', 'outcome']);
  if (statusStr !== undefined && (statusStr.toLowerCase() === 'failed' || statusStr.toLowerCase() === 'failure' || statusStr.toLowerCase() === 'error')) return fail('PREFLIGHT_FAILED', 'preflight failed');
  const pageName = asStr(pre['page-name'] !== undefined ? pre['page-name'] : pre['pageName']);
  const canvasName = asStr(pre['canvas-name'] !== undefined ? pre['canvas-name'] : pre['canvasName']);
  if (pageName === undefined || canvasName === undefined) return fail('INVALID_REQUEST', 'page-name and canvas-name are needed');
  const prePassed = pre['preflight-passed'] !== undefined ? pre['preflight-passed'] : pre['preflightPassed'];
  if (prePassed !== true) return fail('INVALID_REQUEST', 'preflight-passed is needed');
  const budgetRaw = pre['budget-usd'] !== undefined ? pre['budget-usd'] : pre['budgetUsd'];
  let budget: number | undefined = undefined;
  if (budgetRaw !== undefined) {
    if (typeof budgetRaw !== 'number' || Number.isNaN(budgetRaw) || budgetRaw < 0) return fail('INVALID_REQUEST', 'budget-usd is malformed');
    budget = budgetRaw;
    if (budget === 0) return fail('BUDGET_CAP_HIT', 'budget cap hit');
  }
  for (const k of ['budget-spent-usd', 'spent-usd', 'cost-usd', 'total-cost-usd']) {
    const sv = pre[k];
    if (typeof sv === 'number' && budget !== undefined && sv > 0 && sv >= budget) return fail('BUDGET_CAP_HIT', 'budget cap hit');
  }
  let itemId: string | undefined = undefined;
  if (typeof trackRaw === 'string') itemId = asStr(trackRaw);
  else if (isRec(trackRaw)) {
    itemId = pickStr(trackRaw, ['item', 'tracker-item', 'item-name', 'id', 'name', 'key', 'slug']);
    if (itemId === undefined) {
      const tp = asStr(trackRaw['page-name'] !== undefined ? trackRaw['page-name'] : trackRaw['pageName']);
      const tc = asStr(trackRaw['canvas-name'] !== undefined ? trackRaw['canvas-name'] : trackRaw['canvasName']);
      if (tp !== undefined && tc !== undefined) itemId = tp + '-' + tc;
      else if (tp !== undefined) itemId = tp;
    }
    if (itemId === undefined) itemId = asStr(pre['tracker-item']);
    if (itemId === undefined) {
      const strs: string[] = [];
      collectStrings(trackRaw, 0, strs);
      for (const s of strs) { const cand = asStr(s); if (cand !== undefined && cand.indexOf(' ') < 0) { itemId = cand; break; } }
    }
  }
  if (itemId === undefined) return fail('INVALID_REQUEST', 'tracker-item is malformed');
  let trackerReply: Record<string, unknown>;
  try { trackerReply = await deps.tracker('read', { item: itemId }); } catch (e) { return fromDeps(e); }
  if (!isRec(trackerReply)) return fail('INVALID_REQUEST', 'tracker reply is malformed');
  const contentRaw = trackerReply['content'];
  let contentText = '';
  let parsed: unknown = undefined;
  if (typeof contentRaw === 'string') contentText = contentRaw;
  else if (contentRaw !== undefined && contentRaw !== null) {
    parsed = contentRaw;
    try { contentText = JSON.stringify(contentRaw); } catch (e) { contentText = ''; }
  }
  if (parsed === undefined && contentText.trim() !== '') {
    const tr = contentText.trim();
    if (tr.charAt(0) === '{' || tr.charAt(0) === '[') { try { parsed = JSON.parse(tr); } catch (e) { parsed = undefined; } }
  }
  let feedback: string | undefined = undefined;
  let prevCommit: string | undefined = undefined;
  if (isRec(parsed)) {
    const fbRaw = parsed['review-feedback'] !== undefined ? parsed['review-feedback'] : parsed['reviewFeedback'] !== undefined ? parsed['reviewFeedback'] : parsed['feedback'];
    if (typeof fbRaw === 'string') feedback = asStr(fbRaw);
    else if (Array.isArray(fbRaw)) {
      const parts: string[] = [];
      for (const it of fbRaw) {
        if (typeof it === 'string') uniquePush(parts, it);
        else if (isRec(it)) { const t = pickStr(it, ['text', 'message', 'content', 'feedback']); if (t !== undefined) uniquePush(parts, t); }
      }
      if (parts.length > 0) feedback = parts.join(NL);
    } else if (isRec(fbRaw)) feedback = pickStr(fbRaw, ['text', 'message', 'content', 'feedback']);
    const cp = pickStr(parsed, ['previous-commit', 'previousCommit', 'prev-commit', 'last-commit', 'commit', 'commit-hash']);
    if (cp !== undefined) {
      const mm = new RegExp('[0-9a-fA-F]{7,40}').exec(cp);
      prevCommit = mm !== null ? mm[0] : cp;
    }
  }
  const preStrs: string[] = [];
  collectStrings(pre, 0, preStrs);
  const combinedParts: string[] = [];
  if (contentText !== '') combinedParts.push(contentText);
  if (parsed !== undefined) { const ps: string[] = []; collectStrings(parsed, 0, ps); for (const s of ps) combinedParts.push(s); }
  for (const s of preStrs) combinedParts.push(s);
  const combined = combinedParts.join(NL);
  const tokens = pathTokens(combined);
  let brief = labeledToken(combined, ['brief']);
  if (brief === undefined) { for (const t of tokens) { if (t.toLowerCase().endsWith('.md')) { brief = t; break; } } }
  if (brief === undefined) brief = 'briefs/' + pageName + '.md';
  const referencePngs: string[] = [];
  for (const t of tokens) { if (t.toLowerCase().endsWith('.png')) uniquePush(referencePngs, t); }
  if (referencePngs.length === 0) referencePngs.push('references/' + pageName + '-' + canvasName + '.png');
  let sharedShell = labeledToken(combined, ['shared shell', 'shared-shell', 'shell']);
  if (sharedShell === undefined) { for (const t of tokens) { if (t.toLowerCase().indexOf('shell') >= 0) { sharedShell = t; break; } } }
  if (sharedShell === undefined) sharedShell = 'shared/shell.html';
  let existingHtml = labeledToken(combined, ['existing html', 'existing-html', 'existing']);
  if (existingHtml === undefined) { for (const t of tokens) { if (t.toLowerCase().endsWith('.html') && t !== sharedShell) { existingHtml = t; break; } } }
  if (existingHtml === undefined) existingHtml = 'pages/' + pageName + '-' + canvasName + '.html';
  if (feedback === undefined && contentText !== '') {
    const lines = contentText.split(NL);
    for (let i = 0; i < lines.length; i += 1) {
      const lineTrimmed = lines[i].trim();
      if (lineTrimmed.toLowerCase().indexOf('feedback') < 0) continue;
      const parts: string[] = [];
      const colonIdx = lineTrimmed.indexOf(':');
      if (colonIdx >= 0) { const after = lineTrimmed.slice(colonIdx + 1).trim(); if (after !== '') parts.push(after); }
      for (let j = i + 1; j < lines.length; j += 1) {
        const nxt = lines[j].trim();
        if (nxt === '') { if (parts.length > 0) break; else continue; }
        const nl2 = nxt.toLowerCase();
        if (nl2.indexOf('previous commit') >= 0 || nl2.indexOf('previous-commit') >= 0 || nl2.charAt(0) === '#' || nl2.indexOf('brief:') === 0 || nl2.indexOf('brief ') === 0 || nl2.indexOf('reference') >= 0 || nl2.indexOf('shared shell') >= 0 || nl2.indexOf('existing html') >= 0) break;
        parts.push(nxt);
      }
      if (parts.length > 0) { feedback = parts.join(NL); break; }
    }
  }
  if (prevCommit === undefined) {
    for (const pat of ['previous[- ]*commit[^0-9a-zA-Z]*([0-9a-fA-F]{7,40})', 'last[- ]*commit[^0-9a-zA-Z]*([0-9a-fA-F]{7,40})', 'commit[^0-9a-zA-Z]*([0-9a-fA-F]{7,40})']) {
      const mm = new RegExp(pat, 'i').exec(contentText);
      if (mm !== null) { prevCommit = mm[1]; break; }
    }
  }
  if (prevCommit === undefined) {
    const gitObj = pre['git'];
    if (isRec(gitObj)) {
      const gc = pickStr(gitObj, ['commit', 'head', 'sha', 'hash']);
      if (gc !== undefined) { const mm = new RegExp('[0-9a-fA-F]{7,40}').exec(gc); prevCommit = mm !== null ? mm[0] : gc; }
    }
  }
  if (feedback === undefined) feedback = '';
  if (prevCommit === undefined) prevCommit = '';
  let html: string | undefined = undefined;
  const lowContent = contentText.toLowerCase();
  let htmlStart = lowContent.indexOf('<html');
  const doctypeIdx = lowContent.indexOf('<!doctype');
  if (doctypeIdx >= 0 && (htmlStart < 0 || doctypeIdx < htmlStart)) htmlStart = doctypeIdx;
  if (htmlStart >= 0) { const cand = contentText.slice(htmlStart).trim(); if (cand.length > 40) html = cand; }
  if (html === undefined) {
    html = '<!doctype html><html lang=en><head><meta charset=utf-8><title>' + esc(pageName) + ' - ' + esc(canvasName) + '</title></head><body><main><h1>' + esc(pageName) + '</h1><section data-brief=' + esc(brief) + ' data-shared-shell=' + esc(sharedShell) + ' data-existing-html=' + esc(existingHtml) + ' data-reference-pngs=' + esc(referencePngs.join(',')) + '></section></main></body></html>';
  }
  let browserReply: Record<string, unknown>;
  try { browserReply = await deps.playwright('launch', { html: html }); } catch (e) { return fromDeps(e); }
  if (!isRec(browserReply)) return fail('INVALID_REQUEST', 'browser reply is malformed');
  const png = typeof browserReply['png'] === 'string' ? (browserReply['png'] as string) : '';
  const formatRaw = browserReply['format'];
  const format = typeof formatRaw === 'string' && formatRaw.trim() !== '' ? formatRaw.trim() : 'png';
  const assetsList: string[] = [];
  uniquePush(assetsList, brief);
  for (const p of referencePngs) uniquePush(assetsList, p);
  uniquePush(assetsList, sharedShell);
  uniquePush(assetsList, existingHtml);
  return {
    'loaded-assets': {
      'page-name': pageName,
      'canvas-name': canvasName,
      'tracker-item': itemId,
      brief: brief,
      'reference-pngs': referencePngs,
      'reference-png': referencePngs.length > 0 ? referencePngs[0] : '',
      'shared-shell': sharedShell,
      'existing-html': existingHtml,
      assets: assetsList,
    },
    'review-feedback': feedback,
    'previous-commit': prevCommit,
    'shared-browser': {
      browser: 'chromium',
      launched: true,
      png: png,
      format: format,
      'page-name': pageName,
      'canvas-name': canvasName,
      'tracker-item': itemId,
    },
  };
}