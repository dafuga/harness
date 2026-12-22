function fail(): never { const e = new Error('COMMIT_FAILED') as Error & { code: string }; e.code = 'COMMIT_FAILED'; throw e; }
function isObj(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function arr(v: unknown): unknown[] { return Array.isArray(v) ? v : []; }
function normVal(after: unknown): string { if (typeof after !== 'string') return ''; let s = after.trim().toLowerCase(); if (s.endsWith('!important')) s = s.slice(0, s.length - '!important'.length).trim(); return s; }
function isZero(s: string): boolean { return /^[+-]?(?:0+(?:\.0*)?|\.0+)(?:[a-z]+|%)?$/.test(s); }
function countOcc(text: string, needle: string): number { if (needle === '') return 2; let c = 0; let i = text.indexOf(needle); while (i !== -1) { c++; i = text.indexOf(needle, i + Math.max(1, needle.length)); } return c; }
function visible(s: string): string { return s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }
export async function executeApplyEdits(input: Record<string, unknown>, deps: { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isObj(input)) fail();
  const validated = (input as Record<string, unknown>)['validated-request'];
  const brief = (input as Record<string, unknown>)['refine-brief'];
  const proposed = (input as Record<string, unknown>)['proposed-edits'];
  if (!isObj(validated) || !isObj(brief) || !isObj(proposed)) fail();
  const kind: unknown = proposed['kind'];
  const partsRaw = arr(brief['parts']);
  const partNames: unknown[] = [];
  const selectors: Record<string, unknown>[] = [];
  const markupEntries: Record<string, unknown>[] = [];
  for (const p of partsRaw) { if (!isObj(p)) continue; partNames.push(p['part']); for (const s of arr(p['selectors'])) if (isObj(s)) selectors.push(s); for (const m of arr(p['markup'])) if (isObj(m)) markupEntries.push(m); }
  const tokenNames = new Set<string>();
  for (const t of arr(brief['tokens'])) if (isObj(t) && typeof t['name'] === 'string') tokenNames.add(t['name']);
  const skipped: string[] = [];
  for (const n of arr(brief['skipped'])) skipped.push('No editable styles: ' + String(n));
  const keptStyles: Record<string, unknown>[] = [];
  const keptMarkup: Record<string, unknown>[] = [];
  const fixedPropRe = /^(?:color|background(?:-.+)?|border(?:-.+)?|outline(?:-.+)?|fill|stroke|font(?:-.+)?|line-height|letter-spacing|text-shadow|box-shadow|filter|backdrop-filter|accent-color|caret-color|scrollbar-color|text-decoration(?:-.+)?|border-spacing|padding(?:-.+)?|margin(?:-.+)?|(?:row-|column-)?gap|opacity|z-index|transition(?:-.+)?|animation(?:-.+)?)$/;
  const fontLikeRe = /^(?:font(?:-.+)?|line-height|letter-spacing)$/;
  for (const edit of arr(proposed['styles'])) {
    if (!isObj(edit) || typeof edit['file'] !== 'string' || typeof edit['condition'] !== 'string' || typeof edit['selector'] !== 'string') { skipped.push('Unreadable edit'); continue; }
    const file = edit['file'] as string; const condition = edit['condition'] as string; const selector = edit['selector'] as string;
    const where = condition === '' ? selector : selector + ' in ' + condition;
    let count = 0; for (const s of selectors) if (s['file'] === file && s['condition'] === condition && s['selector'] === selector) count++;
    if (count === 0) { skipped.push('Unknown rule: ' + where); continue; }
    if (count > 1) { skipped.push('Repeated rule: ' + where); continue; }
    const propRaw: unknown = edit['property'];
    const prop = typeof propRaw === 'string' ? propRaw.trim().toLowerCase() : '';
    const after: unknown = edit['after'];
    const unsafeProps = ['display', 'visibility', 'position', 'content', '-webkit-text-fill-color'];
    if (unsafeProps.includes(prop) || prop.startsWith('--') || typeof after !== 'string' || after.length === 0 || /[;{}<>]|url\(|expression\(|@import|javascript:/i.test(after)) { skipped.push('Unsafe edit: ' + String(propRaw)); continue; }
    const afterStr = after as string;
    const v = normVal(afterStr);
    let hides = false;
    if (['opacity', 'font-size', 'width', 'height', 'max-width', 'max-height'].includes(prop) && isZero(v)) hides = true;
    if (prop === 'transform') { const re = /(scale3d|scalex|scaley|scalez|scale)\s*\(([^)]*)\)/g; let m: RegExpExecArray | null; while ((m = re.exec(v)) !== null) { const args = m[2].split(','); for (const a of args) if (isZero(a.trim())) hides = true; } }
    if (prop === 'scale') { const pieces = v.split(/\s+/).filter((x) => x.length > 0); for (const a of pieces) if (isZero(a)) hides = true; const re2 = /(scale3d|scalex|scaley|scalez|scale)\s*\(([^)]*)\)/g; let m2: RegExpExecArray | null; while ((m2 = re2.exec(v)) !== null) { const args = m2[2].split(','); for (const a of args) if (isZero(a.trim())) hides = true; } }
    if ((prop === 'clip' || prop === 'clip-path') && v !== 'none' && v !== 'auto') hides = true;
    if (prop === 'content-visibility' && v === 'hidden') hides = true;
    if ((prop === 'color' || prop === 'fill' || prop === 'stroke') && v === 'transparent') hides = true;
    if (hides) { skipped.push('Hides content: ' + String(propRaw)); continue; }
    let unknownToken: string | null = null;
    const tokenRe = /var\(\s*(--[\w-]+)/g; let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(afterStr)) !== null) { if (!tokenNames.has(tm[1])) { unknownToken = tm[1]; break; } }
    if (unknownToken !== null) { skipped.push('Unknown token: ' + unknownToken); continue; }
    if (fixedPropRe.test(prop)) {
      const stripped = v.replace(/var\(\s*--[\w-]+\s*\)/g, ' ');
      const pieces = stripped.split(/[\s,\/]+/);
      const allowed = new Set<string>(['0', 'inherit', 'initial', 'unset']);
      if (!fontLikeRe.test(prop)) for (const a of ['none', 'auto', 'normal', 'transparent', 'currentcolor', 'solid', 'dashed', 'dotted', 'double', 'inset', 'left', 'right', 'top', 'bottom', 'center']) allowed.add(a);
      let fixed = false; for (const piece of pieces) { if (piece !== '' && !allowed.has(piece)) { fixed = true; break; } }
      if (fixed) { skipped.push('Fixed value: ' + String(propRaw) + ': ' + afterStr); continue; }
    }
    keptStyles.push(edit);
  }
  for (const edit of arr(proposed['markup'])) {
    if (!isObj(edit) || typeof edit['file'] !== 'string' || typeof edit['before'] !== 'string' || typeof edit['after'] !== 'string') { skipped.push('Unreadable edit'); continue; }
    const file = edit['file'] as string; const before = edit['before'] as string; const after = edit['after'] as string;
    let occ = 0; for (const e of markupEntries) if (e['file'] === file && typeof e['text'] === 'string') occ += countOcc(e['text'] as string, before);
    if (kind !== 'markup' || occ !== 1) { skipped.push('Unknown markup: ' + before.slice(0, 60)); continue; }
    let unsafe = /<script\b|<style\b|\bon[a-z]+\s*=|javascript:|\{|\bstyle\s*[:=]|hidden/i.test(after);
    if (!unsafe) {
      const attrRe = /(?<![\w-])(?:srcset|src|href|fill|stroke|color)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
      const beforeMatches = new Set<string>(); let bm: RegExpExecArray | null; const bre = /(?<![\w-])(?:srcset|src|href|fill|stroke|color)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi; while ((bm = bre.exec(before)) !== null) beforeMatches.add(bm[0]);
      let am: RegExpExecArray | null; const are = /(?<![\w-])(?:srcset|src|href|fill|stroke|color)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi; while ((am = are.exec(after)) !== null) { if (!beforeMatches.has(am[0])) { unsafe = true; break; } }
      void attrRe;
    }
    if (unsafe) { skipped.push('Unsafe markup: ' + after.slice(0, 60)); continue; }
    if (visible(before) !== visible(after)) { skipped.push('Changed text: ' + after.slice(0, 60)); continue; }
    keptMarkup.push(edit);
  }
  const candidateBase = { kind: kind, parts: partNames, skipped: skipped };
  if (keptStyles.length === 0 && keptMarkup.length === 0) { return { candidate: { commit: null, kind: candidateBase.kind, parts: candidateBase.parts, edits: [], skipped: candidateBase.skipped } }; }
  const files: string[] = []; for (const e of [...keptStyles, ...keptMarkup]) { const f = e['file'] as string; if (!files.includes(f)) files.push(f); }
  let result: Record<string, unknown>;
  try { result = await deps['style-files']('commit', { worktree: validated['worktree'], files: files, message: 'fix: refine ' + String(validated['page']) + ', round ' + String(validated['round']), styles: keptStyles, markup: keptMarkup }); } catch { fail(); }
  if (!isObj(result)) fail();
  const commitRaw: unknown = (result as Record<string, unknown>)['commit'];
  const commit: unknown = commitRaw === undefined ? null : commitRaw;
  if (commit !== null && !(typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit))) fail();
  for (const s of arr((result as Record<string, unknown>)['skipped'])) skipped.push(typeof s === 'string' ? s : String(s));
  const edits = commit === null ? [] : [...keptStyles, ...keptMarkup];
  return { candidate: { commit: commit, kind: kind, parts: partNames, edits: edits, skipped: skipped } };
}
