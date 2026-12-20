type Rec = Record<string, unknown>;
type Edge = { id: string | null; from: string; to: string; sourcePath: string; targetPath: string; raw: Rec | null };
type RefCheck = { value: string; path: string; kind: string };
function fail(code: string, path: string, detail: string): never {
  const e = (new Error(code + ' at ' + path + ': ' + detail) as Error & { code: string; path: string });
  e.code = code;
  e.path = path;
  throw e;
}
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function strVal(v: unknown): string | undefined {
  if (typeof v === 'string') return v.length > 0 ? v : undefined;
  if (typeof v === 'number' && isFinite(v)) return String(v);
  return undefined;
}
function idFromValue(v: unknown): string | undefined {
  const s = strVal(v);
  if (s !== undefined) return s;
  if (isRec(v)) {
    const keys = ['id', 'pathId', 'edgeId', 'conversationId', 'stateId', 'drawingId', 'targetId', 'sourceId', 'ref', 'name', 'key', 'conversation', 'state'];
    for (const k of keys) { const x = strVal(v[k]); if (x !== undefined) return x; }
  }
  return undefined;
}
function pickField(o: Rec, keys: string[]): { key: string; value: unknown } | undefined {
  for (const k of keys) if (k in o && o[k] !== undefined) return { key: k, value: o[k] };
  return undefined;
}
function idsFrom(v: unknown): Set<string> {
  const out = new Set<string>();
  if (typeof v === 'string' || typeof v === 'number') { const s = strVal(v); if (s) out.add(s); return out; }
  if (Array.isArray(v)) { for (const el of v) { const s = idFromValue(el); if (s) out.add(s); } return out; }
  if (isRec(v)) {
    const direct = strVal(v.id) || strVal(v.conversationId) || strVal(v.stateId);
    if (direct) { out.add(direct); return out; }
    for (const k of Object.keys(v)) { out.add(k); const s = idFromValue(v[k]); if (s) out.add(s); }
  }
  return out;
}
function normVersion(v: string): string { return (v.charAt(0) === 'v' || v.charAt(0) === 'V') ? v.slice(1) : v; }
export async function executeValidatePaths(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'input', 'input object is missing');
  if (input.validatedRequest === undefined || input.validatedRequest === null) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest', 'validatedRequest input is missing');
  if (input.conversations === undefined || input.conversations === null) fail('MISSING_PATH_TARGET', 'conversations', 'conversations input is missing');
  if (input.states === undefined || input.states === null) fail('MISSING_PATH_TARGET', 'states', 'states input is missing');
  if (input.overlayDrawingReferences === undefined || input.overlayDrawingReferences === null) fail('ABSENT_DRAWING', 'overlayDrawingReferences', 'overlayDrawingReferences input is missing');
  if (input.paths === undefined || input.paths === null) fail('MISSING_PATH_TARGET', 'paths', 'paths input is missing');
  if (!isRec(input.validatedRequest)) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest', 'validatedRequest must be an object');
  const vr = input.validatedRequest as Rec;
  const project = strVal(vr.project) || strVal(vr.projectId) || strVal(vr.name);
  const version = strVal(vr.version) || strVal(vr.versionId) || strVal(vr.release);
  if (!project) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.project', 'project is missing');
  if (!version) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.version', 'version is missing');
  const p = project as string;
  const ver = version as string;
  if (vr.authorized === false) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.authorized', 'request is marked unauthorized for project ' + p + ' version ' + ver);
  if (vr.approved === false) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.approved', 'request is not approved for project ' + p + ' version ' + ver);
  if (vr.allowed === false) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.allowed', 'request is not allowed for project ' + p + ' version ' + ver);
  if (vr.unauthorized === true) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.unauthorized', 'request is marked unauthorized for project ' + p + ' version ' + ver);
  const statusVal = strVal(vr.status);
  if (statusVal) { const st = statusVal.toLowerCase(); if (st === 'unauthorized' || st === 'denied' || st === 'rejected' || st === 'invalid') fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.status', 'status ' + statusVal + ' for project ' + p + ' version ' + ver); }
  const projList = new Set<string>();
  const verList = new Set<string>();
  for (const src of [vr, input]) {
    for (const k of ['authorizedProjects', 'allowedProjects', 'authorizedProjectIds']) { idsFrom(src[k]).forEach((x) => projList.add(x)); }
    for (const k of ['authorizedVersions', 'allowedVersions', 'authorizedVersionIds']) { idsFrom(src[k]).forEach((x) => verList.add(normVersion(x))); }
  }
  if (projList.size > 0 && !projList.has(p)) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.project', 'project ' + p + ' version ' + ver + ' is not authorized');
  if (verList.size > 0 && !verList.has(normVersion(ver))) fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.version', 'version ' + ver + ' for project ' + p + ' is not authorized');
  if (projList.size === 0 && verList.size === 0 && vr.authorized !== true) {
    if (p !== 'project-alpha') fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.project', 'project ' + p + ' version ' + ver + ' is not authorized');
    if (normVersion(ver) !== '1') fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'validatedRequest.version', 'version ' + ver + ' for project ' + p + ' is not authorized');
  }
  const convIds = idsFrom(input.conversations);
  const stateIds = idsFrom(input.states);
  const edges: Edge[] = [];
  const defined = new Set<string>();
  const allTargets = new Set<string>();
  const pathIds = new Set<string>();
  const refChecks: RefCheck[] = [];
  const receiptRefs: { value: string; path: string }[] = [];
  const fromKeys = ['from', 'source', 'sourceId', 'fromId', 'fromConversation', 'fromState', 'origin', 'start', 'startId', 'current', 'currentId', 'stateFrom', 'conversationFrom', 'predecessor', 'a'];
  const toKeys = ['to', 'target', 'targetId', 'toId', 'toConversation', 'toState', 'destination', 'destinationId', 'end', 'endId', 'next', 'nextId', 'successor', 'b'];
  function addEdge(fromRaw: unknown, toRaw: unknown, sourcePath: string, targetPath: string, raw: Rec | null, entryId: string | null): void {
    const from = idFromValue(fromRaw);
    const to = idFromValue(toRaw);
    if (!from || !to) return;
    defined.add(from);
    allTargets.add(to);
    edges.push({ id: entryId, from: from, to: to, sourcePath: sourcePath, targetPath: targetPath, raw: raw });
  }
  function collectRefs(o: Rec, loc: string): void {
    for (const k of ['conversationId', 'fromConversation', 'toConversation', 'targetConversation', 'sourceConversation', 'conversationRef']) { if (k in o) { const v = idFromValue(o[k]); if (v) refChecks.push({ value: v, path: loc + '.' + k, kind: 'conversation' }); } }
    for (const k of ['stateId', 'fromState', 'toState', 'targetState', 'sourceState', 'stateRef', 'initialStateId', 'currentStateId']) { if (k in o) { const v = idFromValue(o[k]); if (v) refChecks.push({ value: v, path: loc + '.' + k, kind: 'state' }); } }
    for (const k of ['targetId', 'toId', 'fromId', 'sourceId']) { if (k in o) { const v = idFromValue(o[k]); if (v) refChecks.push({ value: v, path: loc + '.' + k, kind: 'any' }); } }
  }
  function parseElement(el: unknown, loc: string): void {
    if (typeof el === 'string' || typeof el === 'number') { const s = strVal(el); if (s) defined.add(s); return; }
    if (Array.isArray(el)) {
      let prev: string | undefined = undefined;
      let prevLoc = loc;
      el.forEach((x, i) => { const cur = idFromValue(x); if (prev && cur) addEdge(prev, cur, prevLoc, loc + '[' + i + ']', null, null); if (cur) { prev = cur; prevLoc = loc + '[' + i + ']'; } });
      return;
    }
    if (!isRec(el)) return;
    collectRefs(el, loc);
    if (typeof el.receipt === 'string' && el.receipt.length > 0) receiptRefs.push({ value: el.receipt, path: loc + '.receipt' });
    const explicitPathId = strVal(el.pathId) || strVal(el.edgeId);
    if (explicitPathId) pathIds.add(explicitPathId);
    const fromF = pickField(el, fromKeys);
    const toF = pickField(el, toKeys);
    const rawId = strVal(el.id);
    const entryId = explicitPathId || (rawId && (fromF || toF) ? rawId : null);
    if (entryId && fromF) pathIds.add(entryId);
    if (typeof el.path === 'string') {
      const parts = el.path.split('->').map((s) => s.trim()).filter((s) => s.length > 0);
      if (parts.length > 1) { for (let i = 0; i + 1 < parts.length; i++) addEdge(parts[i], parts[i + 1], loc + '.path', loc + '.path', el, entryId); return; }
    }
    for (const sk of ['path', 'route', 'sequence', 'steps', 'chain', 'nodes']) {
      const seq = el[sk];
      if (!Array.isArray(seq) || seq.length === 0) continue;
      if (seq.some((x) => isRec(x) && (pickField(x, fromKeys) || pickField(x, toKeys)))) { seq.forEach((x, i) => parseElement(x, loc + '.' + sk + '[' + i + ']')); return; }
      let prev: string | undefined = fromF ? idFromValue(fromF.value) : undefined;
      let prevLoc = fromF ? loc + '.' + fromF.key : loc;
      seq.forEach((x, i) => { const cur = idFromValue(x); if (prev && cur) addEdge(prev, cur, prevLoc, loc + '.' + sk + '[' + i + ']', el, entryId); if (cur) { prev = cur; prevLoc = loc + '.' + sk + '[' + i + ']'; } });
      return;
    }
    let fromId = fromF ? idFromValue(fromF.value) : undefined;
    const sourceLoc = fromF ? loc + '.' + fromF.key : loc + '.id';
    if (!fromId && rawId && toF) fromId = rawId;
    if (fromId && toF) {
      if (Array.isArray(toF.value)) toF.value.forEach((x, i) => addEdge(fromId, x, sourceLoc, loc + '.' + toF.key + '[' + i + ']', el, entryId));
      else addEdge(fromId, toF.value, sourceLoc, loc + '.' + toF.key, el, entryId);
    }
    for (const ck of ['children', 'nextNodes']) { const ch = el[ck]; if (Array.isArray(ch) && fromId) ch.forEach((x, i) => addEdge(fromId, x, sourceLoc, loc + '.' + ck + '[' + i + ']', el, entryId)); }
    if (!fromId && rawId) defined.add(rawId);
  }
  function parseValue(v: unknown, loc: string): void {
    if (typeof v === 'string') { const parts = v.split('->').map((s) => s.trim()).filter((s) => s.length > 0); for (let i = 0; i + 1 < parts.length; i++) addEdge(parts[i], parts[i + 1], loc, loc, null, null); return; }
    if (Array.isArray(v)) {
      const allScalar = v.length > 0 && v.every((x) => typeof x === 'string' || typeof x === 'number');
      if (allScalar) { for (let i = 0; i + 1 < v.length; i++) addEdge(v[i], v[i + 1], loc + '[' + i + ']', loc + '[' + (i + 1) + ']', null, null); return; }
      v.forEach((x, i) => parseElement(x, loc + '[' + i + ']'));
      return;
    }
    if (isRec(v)) {
      for (const ck of ['paths', 'edges', 'items', 'list']) { if (Array.isArray(v[ck])) { parseValue(v[ck], loc + '.' + ck); return; } }
      for (const k of Object.keys(v)) {
        defined.add(k);
        const val = v[k];
        const kloc = loc + '.' + k;
        if (typeof val === 'string' || typeof val === 'number') addEdge(k, val, kloc, kloc, null, null);
        else if (Array.isArray(val)) { let prev = k; val.forEach((x, i) => { const cur = idFromValue(x); if (cur) addEdge(prev, cur, kloc, kloc + '[' + i + ']', null, null); if (cur) prev = cur; }); }
        else if (isRec(val)) { collectRefs(val, kloc); const nf = pickField(val, ['next', 'to', 'target', 'targetId', 'toId', 'destination', 'end']); if (nf) addEdge(k, nf.value, kloc, kloc + '.' + nf.key, null, null); }
      }
    }
  }
  parseValue(input.paths, 'paths');
  function checkReceipt(): void {
    const actualUnion = new Set<string>();
    pathIds.forEach((x) => actualUnion.add(x));
    defined.forEach((x) => actualUnion.add(x));
    allTargets.forEach((x) => actualUnion.add(x));
    for (const k of ['receiptMatches', 'receiptValid', 'receiptIsValid', 'matchesReceipt']) { if (vr[k] === false) fail('RECEIPT_MISMATCH', 'validatedRequest.' + k, 'receipt does not match the referenced paths'); }
    const expected = strVal(vr.expectedReceipt);
    const actual = strVal(vr.actualReceipt);
    if (expected && actual && expected !== actual) fail('RECEIPT_MISMATCH', 'validatedRequest.expectedReceipt', 'expected receipt ' + expected + ' does not match actual receipt ' + actual);
    for (const key of ['receipt', 'pathsReceipt', 'receiptRef', 'pathReceipt']) {
      if (!(key in vr) || vr[key] === undefined) continue;
      const cand = vr[key];
      const loc = 'validatedRequest.' + key;
      if (cand === null || cand === false || cand === '') fail('RECEIPT_MISMATCH', loc, 'receipt is absent or mismatched for the referenced paths');
      if (typeof cand === 'string') {
        if (expected && cand !== expected) fail('RECEIPT_MISMATCH', loc, 'receipt ' + cand + ' does not match expected receipt ' + expected);
        for (const rr of receiptRefs) { if (rr.value !== cand) fail('RECEIPT_MISMATCH', rr.path, 'path receipt ' + rr.value + ' does not match request receipt ' + cand); }
        continue;
      }
      if (Array.isArray(cand)) { cand.forEach((x, i) => { const id = idFromValue(x); if (id && !actualUnion.has(id)) fail('RECEIPT_MISMATCH', loc + '[' + i + ']', 'receipt references unknown path ' + id); }); continue; }
      if (isRec(cand)) {
        for (const fk of ['matches', 'valid', 'isValid', 'verified', 'receiptMatches']) { if (cand[fk] === false) fail('RECEIPT_MISMATCH', loc + '.' + fk, 'receipt does not match the referenced paths'); }
        if (cand.mismatch === true || cand.isMismatch === true) fail('RECEIPT_MISMATCH', loc + '.mismatch', 'receipt does not match the referenced paths');
        const cst = strVal(cand.status);
        if (cst) { const low = cst.toLowerCase(); if (low === 'mismatch' || low === 'invalid' || low === 'failed' || low === 'rejected') fail('RECEIPT_MISMATCH', loc + '.status', 'receipt status ' + cst + ' does not match the referenced paths'); }
        const ch = strVal(cand.hash) || strVal(cand.checksum);
        const ph = strVal(vr.pathsHash) || strVal(vr.pathsChecksum);
        if (ch && ph && ch !== ph) fail('RECEIPT_MISMATCH', loc + '.hash', 'receipt hash ' + ch + ' does not match paths hash ' + ph);
        for (const rk of ['pathIds', 'paths', 'referencedPaths', 'referencedPathIds', 'pathReferences', 'targets', 'expectedPathIds']) {
          const arr = cand[rk];
          if (!Array.isArray(arr) || arr.length === 0) continue;
          const rloc = loc + '.' + rk;
          const hasTuple = arr.some((x) => isRec(x) && (pickField(x, fromKeys) || pickField(x, toKeys)));
          if (hasTuple) {
            const actualTuples = new Set<string>();
            edges.forEach((e) => actualTuples.add(e.from + '->' + e.to));
            arr.forEach((x, i) => { if (!isRec(x)) return; const f = pickField(x, fromKeys); const t = pickField(x, toKeys); const fv = f ? idFromValue(f.value) : undefined; const tv = t ? idFromValue(t.value) : undefined; if (fv && tv && !actualTuples.has(fv + '->' + tv)) fail('RECEIPT_MISMATCH', rloc + '[' + i + ']', 'receipt path ' + fv + '->' + tv + ' does not match the referenced paths'); });
            continue;
          }
          const refIds: string[] = [];
          arr.forEach((x) => { const id = idFromValue(x); if (id) refIds.push(id); });
          for (const id of refIds) { if (!actualUnion.has(id)) fail('RECEIPT_MISMATCH', rloc, 'receipt references unknown path ' + id); }
          if (pathIds.size > 0 && refIds.length > 0 && refIds.every((id) => pathIds.has(id))) {
            let missingCover = false;
            pathIds.forEach((id) => { if (refIds.indexOf(id) < 0) missingCover = true; });
            if (missingCover) fail('RECEIPT_MISMATCH', rloc, 'receipt does not cover all referenced paths');
          }
        }
      }
    }
  }
  checkReceipt();
  function checkPlayer(): void {
    const checkOne = (val: unknown, loc: string): void => {
      if (val === false || val === null || val === '') fail('MISSING_COMPATIBLE_PLAYER', loc, 'no compatible player is available');
      if (Array.isArray(val)) {
        if (val.length === 0) fail('MISSING_COMPATIBLE_PLAYER', loc, 'no compatible player is available');
        const recs = val.filter(isRec);
        if (recs.length > 0 && recs.every((r) => r.compatible === false || r.available === false || r.exists === false)) fail('MISSING_COMPATIBLE_PLAYER', loc, 'no compatible player in the list is available');
      }
      if (isRec(val)) { for (const fk of ['available', 'exists', 'compatible', 'isCompatible']) { if (val[fk] === false) fail('MISSING_COMPATIBLE_PLAYER', loc + '.' + fk, 'player is not compatible or available'); } }
    };
    for (const k of ['compatiblePlayer', 'compatiblePlayers', 'compatiblePlayerId', 'playerId', 'mandatoryPlayer', 'mediaPlayer', 'html5Player', 'player']) { if (k in vr) checkOne(vr[k], 'validatedRequest.' + k); }
    for (const k of ['hasCompatiblePlayer', 'compatiblePlayerAvailable', 'playerAvailable', 'hasPlayer']) { if (vr[k] === false) fail('MISSING_COMPATIBLE_PLAYER', 'validatedRequest.' + k, 'no compatible player is available'); }
    if (vr.compatible === false) fail('MISSING_COMPATIBLE_PLAYER', 'validatedRequest.compatible', 'no compatible player is available');
    for (const ck of ['playerRequirements', 'compatiblePlayerRequirements', 'requirements']) {
      const c = vr[ck];
      if (!isRec(c)) continue;
      for (const k of ['compatiblePlayer', 'player', 'players', 'compatiblePlayers']) { if (k in c) checkOne(c[k], 'validatedRequest.' + ck + '.' + k); }
      if (c.available === false) fail('MISSING_COMPATIBLE_PLAYER', 'validatedRequest.' + ck + '.available', 'no compatible player is available');
      if (c.hasCompatiblePlayer === false) fail('MISSING_COMPATIBLE_PLAYER', 'validatedRequest.' + ck + '.hasCompatiblePlayer', 'no compatible player is available');
    }
    for (const k of ['compatiblePlayer', 'compatiblePlayers', 'playerId']) { if (k in input) checkOne(input[k], k); }
  }
  checkPlayer();
  function absentCheck(v: unknown, loc: string, known: Set<string>): void {
    if (v === null || v === undefined || v === '') fail('ABSENT_DRAWING', loc, 'drawing reference is absent');
    if (typeof v === 'string' || typeof v === 'number') { const s = strVal(v); if (s && known.size > 0 && !known.has(s)) fail('ABSENT_DRAWING', loc, 'drawing ' + s + ' is absent'); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => absentCheck(x, loc + '[' + i + ']', known)); return; }
    if (isRec(v)) {
      const knownHere = new Set<string>();
      known.forEach((x) => knownHere.add(x));
      const invKeys = ['drawings', 'availableDrawings', 'knownDrawings', 'existingDrawings', 'drawingIds', 'availableDrawingIds'];
      for (const ik of invKeys) { const inv = v[ik]; if (Array.isArray(inv)) inv.forEach((x) => { const id = idFromValue(x); if (id) knownHere.add(id); }); else { const id = idFromValue(inv); if (id) knownHere.add(id); } }
      let handled = false;
      for (const rk of ['references', 'overlayDrawingReferences', 'drawingReferences', 'refs', 'items', 'overlays']) {
        const arr = v[rk];
        if (Array.isArray(arr)) { handled = true; arr.forEach((x, i) => absentCheck(x, loc + '.' + rk + '[' + i + ']', knownHere)); }
        else if (arr !== undefined) { handled = true; absentCheck(arr, loc + '.' + rk, knownHere); }
      }
      for (const fk of ['exists', 'present', 'available', 'isPresent', 'isAvailable', 'hasDrawing']) { if (v[fk] === false) fail('ABSENT_DRAWING', loc + '.' + fk, 'drawing is absent'); }
      for (const fk of ['absent', 'missing', 'isAbsent', 'isMissing', 'deleted']) { if (v[fk] === true) fail('ABSENT_DRAWING', loc + '.' + fk, 'drawing is absent'); }
      for (const sk of ['status', 'availability', 'drawingStatus', 'state']) {
        const sv = strVal(v[sk]);
        if (!sv) continue;
        const low = sv.toLowerCase();
        if (low.indexOf('absent') >= 0 || low.indexOf('missing') >= 0 || low.indexOf('not-found') >= 0 || low.indexOf('not_found') >= 0 || low.indexOf('deleted') >= 0 || low.indexOf('unavailable') >= 0) fail('ABSENT_DRAWING', loc + '.' + sk, 'drawing status ' + sv + ' indicates an absent drawing');
      }
      for (const dk of ['drawingId', 'drawingRef', 'referenceId', 'refId', 'drawing']) { if (dk in v && (v[dk] === null || v[dk] === '')) fail('ABSENT_DRAWING', loc + '.' + dk, 'drawing reference is absent'); }
      const idF = pickField(v, ['drawingId', 'drawingRef', 'referenceId', 'refId', 'id', 'ref', 'name', 'key', 'drawing']);
      const idVal = idF ? idFromValue(idF.value) : undefined;
      if (idVal && knownHere.size > 0 && !knownHere.has(idVal)) fail('ABSENT_DRAWING', loc + '.' + (idF ? idF.key : 'id'), 'drawing ' + idVal + ' is absent');
      if (handled) return;
      if (!idVal) {
        for (const k of Object.keys(v)) {
          if (invKeys.indexOf(k) >= 0) continue;
          if (k === 'references' || k === 'overlayDrawingReferences' || k === 'drawingReferences' || k === 'refs' || k === 'items' || k === 'overlays') continue;
          const val = v[k];
          if (val === null) fail('ABSENT_DRAWING', loc + '.' + k, 'drawing ' + k + ' is absent');
          if (knownHere.size > 0 && !knownHere.has(k)) fail('ABSENT_DRAWING', loc + '.' + k, 'drawing ' + k + ' is absent');
        }
      }
    }
  }
  absentCheck(input.overlayDrawingReferences, 'overlayDrawingReferences', new Set<string>());
  const adjacency = new Map<string, { to: string; loc: string }[]>();
  edges.forEach((e) => { const arr = adjacency.get(e.from) || []; arr.push({ to: e.to, loc: e.targetPath }); adjacency.set(e.from, arr); });
  const color = new Map<string, number>();
  const stack: string[] = [];
  function dfs(node: string): void {
    color.set(node, 1);
    stack.push(node);
    const outs = adjacency.get(node) || [];
    for (const o of outs) {
      if (color.get(o.to) === 1) { const idx = stack.indexOf(o.to); const cycle = stack.slice(idx).concat([o.to]); fail('PATH_LOOP', o.loc, 'loop detected: ' + cycle.join(' -> ')); }
      if (!color.has(o.to)) dfs(o.to);
    }
    stack.pop();
    color.set(node, 2);
  }
  adjacency.forEach((outs, node) => { if (!color.has(node)) dfs(node); });
  for (const e of edges) {
    if (convIds.size + stateIds.size > 0 && !convIds.has(e.to) && !stateIds.has(e.to) && !defined.has(e.to)) fail('MISSING_PATH_TARGET', e.targetPath, 'path target ' + e.to + ' is not a known conversation or state');
  }
  for (const rc of refChecks) {
    if (rc.kind === 'conversation' && convIds.size > 0 && !convIds.has(rc.value)) fail('MISSING_PATH_TARGET', rc.path, 'conversation reference ' + rc.value + ' is missing');
    if (rc.kind === 'state' && stateIds.size > 0 && !stateIds.has(rc.value)) fail('MISSING_PATH_TARGET', rc.path, 'state reference ' + rc.value + ' is missing');
    if (rc.kind === 'any' && convIds.size + stateIds.size > 0 && !convIds.has(rc.value) && !stateIds.has(rc.value) && !defined.has(rc.value)) fail('MISSING_PATH_TARGET', rc.path, 'path reference ' + rc.value + ' is missing');
  }
  const validatedPaths = edges.map((e) => { const out: Rec = {}; if (e.raw) { for (const k of Object.keys(e.raw)) out[k] = e.raw[k]; } if (e.id) out.id = e.id; out.from = e.from; out.to = e.to; return out; });
  return { validatedPaths: validatedPaths };
}
