function makeErr(code: string, message: string): Error { const e: any = new Error(message); e.code = code; return e; }
function failAt(part: string, cropId: string, field: string): never { throw makeErr('TEST_DATA_MISMATCH', part + ', ' + cropId + ', ' + field); }
function tidy(v: unknown): string { return String(v ?? '').replace(/\s+/g, ' ').trim(); }
function isObj(v: unknown): boolean { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function lastSeg(p: string): string { const a = p.split('.'); return a[a.length - 1]; }
function starPath(p: string): string { return p.split('.').map((s) => /^\d+$/.test(s) ? '*' : s).join('.'); }
function asArray(v: unknown): any[] { if (Array.isArray(v)) return v as any[]; if (isObj(v) && Array.isArray((v as any).records)) return (v as any).records; return []; }
function asArrayOrNull(v: unknown): any[] | null { if (Array.isArray(v)) return v as any[]; if (isObj(v) && Array.isArray((v as any).records)) return (v as any).records; return null; }
function strOf(v: unknown): string { if (typeof v === 'string') return tidy(v); if (typeof v === 'number' || typeof v === 'boolean') return tidy(String(v)); return ''; }
type Leaf = { path: string; name: string; kind: string; value: any; choices?: any[] };
type ListLike = { path: string; name: string; kind: string; length: number; items: string[] };
function walkLevel(defs: any[], obj: any, base: string, part: string, cropId: string, leaves: Leaf[], lists: ListLike[]): void {
  if (!isObj(obj)) failAt(part, cropId, base || 'props');
  const byName: Record<string, any> = {};
  for (const d of defs) if (d && typeof d.name === 'string') byName[d.name] = d;
  for (const k of Object.keys(obj)) { const p = base ? base + '.' + k : k; const d = byName[k]; if (!d) failAt(part, cropId, p); if (d.kind === 'action') failAt(part, cropId, p); }
  for (const d of defs) {
    if (!d || typeof d.name !== 'string') continue;
    const path = base ? base + '.' + d.name : d.name;
    if (d.kind === 'action') continue;
    const v = obj[d.name];
    if (v === undefined || v === null) { if (d.required) failAt(part, cropId, path); continue; }
    const kind = String(d.kind);
    let typeOk = true;
    if (kind === 'text' || kind === 'content') typeOk = typeof v === 'string';
    else if (kind === 'number') typeOk = typeof v === 'number' && Number.isFinite(v);
    else if (kind === 'flag') typeOk = typeof v === 'boolean';
    else if (kind === 'mixed') typeOk = typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
    else if (kind === 'texts' || kind === 'list') typeOk = Array.isArray(v);
    else if (kind === 'object') typeOk = isObj(v);
    else typeOk = false;
    if (!typeOk) failAt(part, cropId, path);
    if (Array.isArray(d.choices) && (kind === 'text' || kind === 'content' || kind === 'number' || kind === 'flag' || kind === 'mixed')) { let found = false; for (const c of d.choices) if (c === v) found = true; if (!found) failAt(part, cropId, path); }
    if (kind === 'text' || kind === 'content' || kind === 'number' || kind === 'flag' || kind === 'mixed') leaves.push({ path, name: d.name, kind, value: v, choices: Array.isArray(d.choices) ? d.choices : undefined });
    else if (kind === 'texts') { const items: string[] = []; for (let i = 0; i < v.length; i++) { if (typeof v[i] !== 'string') failAt(part, cropId, path + '.' + i); items.push(v[i]); } lists.push({ path, name: d.name, kind, length: v.length, items }); }
    else if (kind === 'list') { lists.push({ path, name: d.name, kind, length: v.length, items: [] }); for (let i = 0; i < v.length; i++) { if (!isObj(v[i])) failAt(part, cropId, path + '.' + i); walkLevel(Array.isArray(d.fields) ? d.fields : [], v[i], path + '.' + i, part, cropId, leaves, lists); } }
    else if (kind === 'object') walkLevel(Array.isArray(d.fields) ? d.fields : [], v, path, part, cropId, leaves, lists);
  }
}
function effKind(leaf: Leaf): string { if (leaf.kind === 'mixed') { if (typeof leaf.value === 'string') return 'text'; if (typeof leaf.value === 'number') return 'number'; return 'flag'; } if (leaf.kind === 'content') return 'text'; return leaf.kind; }
export async function executeCheckTestData(input: Record<string, unknown>, deps: { "crop-data": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const target = input['validated target name'];
  const cropContents = input['crop contents'];
  const currentRaw = input['current test data'];
  const proposedRaw = input['proposed test data'];
  if (typeof target !== 'string' || !target) throw makeErr('TEST_DATA_MISMATCH', 'validated target name');
  if (!isObj(cropContents)) throw makeErr('TEST_DATA_MISMATCH', 'crop contents');
  if (currentRaw === undefined || currentRaw === null || proposedRaw === undefined || proposedRaw === null) throw makeErr('TEST_DATA_MISMATCH', 'test data');
  const currentArr = asArrayOrNull(currentRaw); const proposedArr = asArrayOrNull(proposedRaw);
  if (currentArr === null || proposedArr === null) throw makeErr('TEST_DATA_MISMATCH', 'test data');
  const crops: any[] = Array.isArray((cropContents as any).crops) ? (cropContents as any).crops : null as any;
  if (!crops) throw makeErr('TEST_DATA_MISMATCH', 'crop contents');
  const parts: any[] = Array.isArray((cropContents as any).parts) ? (cropContents as any).parts : [];
  const currentMap = new Map<string, any>();
  for (const r of currentArr) { if (!isObj(r)) continue; let id: any = undefined; if (isObj((r as any).crop)) id = (r as any).crop.id; else if (typeof (r as any).crop === 'string') id = (r as any).crop; else if (typeof (r as any).id === 'string') id = (r as any).id; if (typeof id === 'string' && !currentMap.has(id)) currentMap.set(id, r); }
  const records: any[] = []; const newRecords: any[] = [];
  for (const crop of crops) {
    const cropId = String(crop && crop.id !== undefined ? crop.id : ''); const partName = String(crop && crop.part !== undefined ? crop.part : '');
    if (currentMap.has(cropId)) { records.push(currentMap.get(cropId)); continue; }
    let partDef: any = null; for (const p of parts) if (p && p.part === crop.part) { partDef = p; break; }
    if (!partDef) failAt(partName, cropId, 'part');
    let row: any = null;
    for (const r of proposedArr) { if (!isObj(r)) continue; let rid: any = undefined; if (typeof (r as any).crop === 'string') rid = (r as any).crop; else if (isObj((r as any).crop)) rid = (r as any).crop.id; else if (typeof (r as any).id === 'string') rid = (r as any).id; if (rid === cropId) { row = r; break; } }
    if (!row) failAt(partName, cropId, 'crop');
    const propsVal: any = row.props === undefined ? {} : row.props;
    if (!isObj(propsVal)) failAt(partName, cropId, 'props');
    const inferred: any[] = row.inferred === undefined ? [] : row.inferred;
    if (!Array.isArray(inferred)) failAt(partName, cropId, 'inferred');
    const derived: any[] = row.derived === undefined ? [] : row.derived;
    if (!Array.isArray(derived)) failAt(partName, cropId, 'derived');
    const leaves: Leaf[] = []; const lists: ListLike[] = [];
    walkLevel(Array.isArray(partDef.props) ? partDef.props : [], propsVal, '', partName, cropId, leaves, lists);
    const infSet = new Set<string>(); for (const e of inferred) if (typeof e === 'string') infSet.add(e);
    const isInf = (p: string): boolean => infSet.has(p) || infSet.has(starPath(p));
    for (const e of inferred) {
      if (typeof e !== 'string') failAt(partName, cropId, 'inferred');
      const matchingLeaves = leaves.filter((l) => l.path === e || starPath(l.path) === e);
      const fitsList = lists.some((l) => l.path === e || starPath(l.path) === e);
      if (matchingLeaves.length === 0 && !fitsList) failAt(partName, cropId, e);
      for (const leaf of matchingLeaves) {
        if (effKind(leaf) !== 'text' || typeof leaf.value !== 'string') continue;
        const val: string = leaf.value;
        if (val === '') continue;
        let isChoice = false; if (leaf.choices) for (const c of leaf.choices) if (c === val) isChoice = true;
        if (isChoice) continue;
        const isDate = /^\d{4}-\d{2}-\d{2}(T[0-9:.]+Z)?$/.test(val);
        const slug = /^[a-z0-9][a-z0-9._:-]{0,31}$/.test(val);
        if (!isDate && !slug) failAt(partName, cropId, leaf.path);
        if (/^(sk|pk|rk|gh[a-z]|xox[a-z]|(key|token|secret)[-_])/i.test(val)) failAt(partName, cropId, leaf.path);
      }
    }
    const shows: any = isObj(crop.shows) ? crop.shows : {};
    const textsArr: any[] = Array.isArray(shows.texts) ? shows.texts : [];
    const picturesArr: string[] = (Array.isArray(shows.pictures) ? shows.pictures : []).map(strOf);
    const iconsArr: string[] = (Array.isArray(shows.icons) ? shows.icons : []).map(strOf);
    const valuesArr: string[] = (Array.isArray(shows.values) ? shows.values : []).map(strOf);
    const countsArr: any[] = Array.isArray(shows.counts) ? shows.counts : [];
    const statesArr: any[] = Array.isArray(shows.states) ? shows.states : [];
    const whole = tidy(textsArr.map((t) => tidy(t)).join(' '));
    const containsShown = (t: string): boolean => { if (whole.includes(t)) return true; for (const s of picturesArr) if (s.includes(t)) return true; for (const s of iconsArr) if (s.includes(t)) return true; for (const s of valuesArr) if (s.includes(t)) return true; return false; };
    const foundNums: number[] = [];
    const numSources = [whole].concat(picturesArr, iconsArr, valuesArr);
    for (const s of numSources) { const m = s.match(/\d+(?:\.\d+)?/g); if (m) for (const x of m) foundNums.push(Number(x)); }
    for (const leaf of leaves) {
      if (isInf(leaf.path)) continue;
      const ek = effKind(leaf);
      if (ek === 'text') { const t = tidy(leaf.value); if (t !== '' && !containsShown(t)) failAt(partName, cropId, leaf.path); }
      else if (ek === 'number') { let ok = false; for (const c of countsArr) if (c && c.count === leaf.value) ok = true; if (!ok) for (const n of foundNums) if (n === leaf.value) ok = true; if (!ok) failAt(partName, cropId, leaf.path); }
      else if (ek === 'flag') { let has = false; for (const s of statesArr) if (s && s.name === lastSeg(leaf.path)) has = true; if ((leaf.value === true) !== has) failAt(partName, cropId, leaf.path); }
    }
    for (const l of lists) { if (isInf(l.path)) continue; let ok = false; for (const c of countsArr) if (c && c.count === l.length) ok = true; if (!ok) failAt(partName, cropId, l.path); }
    for (let i = 0; i < derived.length; i++) {
      const d = derived[i]; if (!isObj(d)) failAt(partName, cropId, 'derived.' + i);
      if (typeof d.text !== 'string') failAt(partName, cropId, 'derived.' + i + '.text');
      if (typeof d.from !== 'string') failAt(partName, cropId, 'derived.' + i + '.from');
      let ok = false; for (const leaf of leaves) if (isInf(leaf.path) && (leaf.path === d.from || starPath(leaf.path) === d.from)) ok = true;
      if (!ok) failAt(partName, cropId, 'derived.' + i + '.from');
      const t = tidy(d.text); if (t === '' || !containsShown(t)) failAt(partName, cropId, 'derived.' + i + '.text');
    }
    const removals: string[] = [];
    for (const leaf of leaves) { if (isInf(leaf.path)) continue; const ek = effKind(leaf); if (ek === 'flag') continue; if (ek === 'text') { const t = tidy(leaf.value); if (t) removals.push(t); } else if (ek === 'number') removals.push(tidy(String(leaf.value))); }
    for (const l of lists) if (!isInf(l.path)) for (const it of l.items) { const t = tidy(it); if (t) removals.push(t); }
    if (Array.isArray(partDef.fixedTexts)) for (const f of partDef.fixedTexts) { const t = tidy(f); if (t) removals.push(t); }
    for (const d of derived) { const t = tidy(d.text); if (t) removals.push(t); }
    removals.sort((a, b) => b.length - a.length);
    const targets: string[] = [whole].concat(picturesArr, iconsArr.filter((x) => x !== 'icon'), valuesArr);
    for (let ti = 0; ti < targets.length; ti++) { let s = targets[ti]; for (const r of removals) if (r) s = s.split(r).join(''); if (/[\p{L}\p{N}]/u.test(s)) failAt(partName, cropId, 'shows'); }
    for (const c of countsArr) { const cnt = c ? c.count : undefined; let ok = false; for (const l of lists) if (l.length === cnt) ok = true; if (!ok) for (const leaf of leaves) if (effKind(leaf) === 'number' && leaf.value === cnt) ok = true; if (!ok) failAt(partName, cropId, c && typeof c.name === 'string' ? c.name : 'counts'); }
    for (const s of statesArr) {
      let ok = false;
      for (const leaf of leaves) if (effKind(leaf) === 'flag' && leaf.value === true && lastSeg(leaf.path) === (s ? s.name : undefined)) ok = true;
      if (!ok) for (const leaf of leaves) if (effKind(leaf) === 'text' && typeof leaf.value === 'string' && tidy(leaf.value).toLowerCase() === tidy(s && s.on !== undefined ? s.on : '').toLowerCase()) ok = true;
      if (!ok) failAt(partName, cropId, s && typeof s.name === 'string' ? s.name : 'states');
    }
    const actions: string[] = []; for (const d of (Array.isArray(partDef.props) ? partDef.props : [])) if (d && d.kind === 'action' && typeof d.name === 'string') actions.push(d.name);
    const record: any = { crop: { id: crop.id, sha256: crop.sha256 }, partSha256: crop.partSha256 !== undefined ? crop.partSha256 : partDef.sha256, props: propsVal, actions, inferred, derived, shows: crop.shows, box: crop.box, viewport: crop.viewport, state: crop.state, fixedTime: crop.fixedTime };
    records.push(record); newRecords.push(record);
  }
  if (newRecords.length > 0) {
    const ids = newRecords.map((r: any) => r.crop.id);
    let resp: any = null;
    try { resp = await deps['crop-data']('write', { target, records: newRecords }); } catch (err) { throw makeErr('TEST_DATA_NOT_WRITTEN', 'TEST_DATA_NOT_WRITTEN'); }
    const written = resp ? resp.written : undefined;
    let exact = Array.isArray(written) && written.length === ids.length;
    if (exact) for (let i = 0; i < ids.length; i++) if (written[i] !== ids[i]) exact = false;
    if (!exact) throw makeErr('TEST_DATA_NOT_WRITTEN', 'TEST_DATA_NOT_WRITTEN');
  }
  return { 'test data': { records } };
}
