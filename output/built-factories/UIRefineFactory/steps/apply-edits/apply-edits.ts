function failCommit(): never { const e: any = new Error('COMMIT_FAILED'); e.code = 'COMMIT_FAILED'; throw e; }
function isObj(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
export async function executeApplyEdits(input: Record<string, unknown>, deps: { 'style-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isObj(input)) failCommit();
  const vr: any = (input as any)['validated-request'];
  const brief: any = (input as any)['refine-brief'];
  const prop: any = (input as any)['proposed-edits'];
  if (!isObj(vr) || !isObj(brief) || !isObj(prop)) failCommit();
  const kind: any = prop.kind;
  const briefParts: any[] = Array.isArray(brief.parts) ? brief.parts : [];
  const parts: any[] = briefParts.filter((p: any) => isObj(p)).map((p: any) => p.part);
  const selectors: any[] = [];
  const markupEntries: any[] = [];
  for (const p of briefParts) {
    if (!isObj(p)) continue;
    if (Array.isArray((p as any).selectors)) for (const s of (p as any).selectors) selectors.push(s);
    if (Array.isArray((p as any).markup)) for (const m of (p as any).markup) markupEntries.push(m);
  }
  const skipped: string[] = [];
  const keptStyles: any[] = [];
  const keptMarkup: any[] = [];
  const zeroRe = /^[+-]?(?:0+(?:\.0*)?|\.0+)(?:[a-z]+|%)?$/;
  const isZero = (v: string) => zeroRe.test(v);
  const hides = (propNorm: string, rawAfter: unknown): boolean => {
    if (typeof rawAfter !== 'string') return false;
    let v = rawAfter.trim().toLowerCase();
    if (v.endsWith('!important')) v = v.slice(0, -10).trim();
    if (propNorm === 'opacity' || propNorm === 'font-size' || propNorm === 'width' || propNorm === 'height' || propNorm === 'max-width' || propNorm === 'max-height') return isZero(v);
    if (propNorm === 'transform' || propNorm === 'scale') {
      const re = /scale(?:3d|x|y|z)?\s*\(([^)]*)\)/g;
      let m: any;
      while ((m = re.exec(v)) !== null) {
        const args = String(m[1]).split(',').map((s: string) => s.trim());
        if (args.some((a: string) => isZero(a))) return true;
      }
      if (propNorm === 'scale') {
        const toks = v.split(/\s+/).filter((t: string) => t.length > 0);
        if (toks.some((t: string) => isZero(t))) return true;
      }
      return false;
    }
    if (propNorm === 'clip' || propNorm === 'clip-path') return v !== 'none' && v !== 'auto';
    if (propNorm === 'content-visibility') return v === 'hidden';
    return false;
  };
  const stylesArr: any[] = Array.isArray(prop.styles) ? prop.styles : [];
  for (const ed of stylesArr) {
    if (!isObj(ed) || typeof ed.file !== 'string') { skipped.push('Unreadable edit'); continue; }
    const matches = selectors.filter((s: any) => isObj(s) && s.file === ed.file && s.selector === ed.selector);
    if (matches.length === 0) { skipped.push('Unknown rule: ' + ed.selector); continue; }
    if (matches.length > 1) { skipped.push('Repeated rule: ' + ed.selector); continue; }
    const propNorm = typeof ed.property === 'string' ? ed.property.trim().toLowerCase() : '';
    const after: any = ed.after;
    if (propNorm === 'display' || propNorm === 'visibility' || propNorm === 'position' || propNorm === 'content' || typeof after !== 'string' || after.length === 0 || /[;{}<>]|url\(|expression\(|@import|javascript:/i.test(after)) { skipped.push('Unsafe edit: ' + ed.property); continue; }
    if (hides(propNorm, after)) { skipped.push('Hides content: ' + ed.property); continue; }
    keptStyles.push(ed);
  }
  const visible = (t: unknown): string => {
    const s = typeof t === 'string' ? t : String((t as any) ?? '');
    return s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  };
  const attrMatches = (t: unknown): string[] => {
    if (typeof t !== 'string') return [];
    const re = /(?<![\w-])(?:srcset|src|href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
    return t.match(re) ?? [];
  };
  const first60 = (t: unknown): string => (typeof t === 'string' ? t : String((t as any) ?? '')).slice(0, 60);
  const markupArr: any[] = Array.isArray(prop.markup) ? prop.markup : [];
  for (const ed of markupArr) {
    if (!isObj(ed) || typeof ed.file !== 'string') { skipped.push('Unreadable edit'); continue; }
    let text: any = '';
    let found = false;
    for (const en of markupEntries) {
      if (isObj(en) && en.file === ed.file) { text = typeof en.text === 'string' ? en.text : ''; found = true; break; }
    }
    let count = 0;
    if (found && typeof ed.before === 'string' && ed.before.length > 0 && typeof text === 'string') count = text.split(ed.before).length - 1;
    if (kind !== 'markup' || count !== 1) { skipped.push('Unknown markup: ' + first60(ed.before)); continue; }
    let unsafe = false;
    if (typeof ed.after !== 'string') unsafe = true;
    else if (/<script\b|<style\b|\bon[a-z]+\s*=|javascript:|\{|\bstyle\s*[:=]|hidden/i.test(ed.after)) unsafe = true;
    else {
      const beforeAttrs = attrMatches(ed.before);
      for (const a of attrMatches(ed.after)) { if (!beforeAttrs.includes(a)) { unsafe = true; break; } }
    }
    if (unsafe) { skipped.push('Unsafe markup: ' + first60(ed.after)); continue; }
    if (visible(ed.before) !== visible(ed.after)) { skipped.push('Changed text: ' + first60(ed.after)); continue; }
    keptMarkup.push(ed);
  }
  if (keptStyles.length === 0 && keptMarkup.length === 0) {
    return { candidate: { commit: null, kind, parts, edits: [], skipped } };
  }
  const files: string[] = [];
  for (const ed of [...keptStyles, ...keptMarkup]) { if (!files.includes(ed.file)) files.push(ed.file); }
  const message = 'fix: refine ' + vr.page + ', round ' + vr.round;
  let reply: any;
  try {
    if (!deps || typeof deps['style-files'] !== 'function') failCommit();
    reply = await deps['style-files']('commit', { worktree: vr.worktree, files, message, styles: keptStyles, markup: keptMarkup });
  } catch (e: any) {
    if (e && e.code === 'COMMIT_FAILED') throw e;
    failCommit();
  }
  if (!isObj(reply)) failCommit();
  const commit: any = reply.commit;
  if (commit !== null && !(typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit))) failCommit();
  if (Array.isArray(reply.skipped)) for (const s of reply.skipped) skipped.push(typeof s === 'string' ? s : String(s));
  const edits = commit === null ? [] : [...keptStyles, ...keptMarkup];
  return { candidate: { commit, kind, parts, edits, skipped } };
}
