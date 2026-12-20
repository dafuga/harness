type AnyObj = Record<string, unknown>;
type Edge = { id: string; from: string; to: string; raw: AnyObj };
function isObj(v: unknown): v is AnyObj { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function clone<T>(v: T): T { if (v === undefined) { return v; } return JSON.parse(JSON.stringify(v)) as T; }
function strVal(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined; }
function arrVal(v: unknown): unknown[] { return Array.isArray(v) ? v : []; }
function numVal(v: unknown): number | undefined { if (typeof v === 'number' && isFinite(v)) { return v; } if (typeof v === 'string' && v.trim().length > 0) { const n = Number(v); if (isFinite(n)) { return n; } } return undefined; }
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function normVersion(v: string): string { let s = v.trim(); if (s.charAt(0) === 'v' || s.charAt(0) === 'V') { s = s.slice(1); } const parts = s.split('.'); const numeric = parts.length > 0 && parts.every((p) => p.length > 0 && p.split('').every((c) => c >= '0' && c <= '9')); if (!numeric) { return s.toLowerCase(); } const nums = parts.map((p) => String(parseInt(p, 10))); while (nums.length < 3) { nums.push('0'); } return nums.join('.'); }
function containsVersion(list: string[], value: string): boolean { const n = normVersion(value); return list.some((x) => x === value || normVersion(x) === n); }
function collectVersions(value: unknown, out: string[]): void { if (typeof value === 'string') { const t = value.trim(); if (t.length > 0) { out.push(t); } return; } if (typeof value === 'number' && isFinite(value)) { out.push(String(value)); return; } if (Array.isArray(value)) { for (const item of value) { collectVersions(item, out); } return; } if (isObj(value)) { const keys = ['version', 'playerVersion', 'approvedPlayerVersion', 'compatiblePlayerVersion', 'selectedPlayerVersion', 'resolvedPlayerVersion', 'value', 'id']; for (const k of keys) { const v = value[k]; if (typeof v === 'string' || typeof v === 'number' || Array.isArray(v)) { collectVersions(v, out); return; } } } }
function versionListFrom(value: unknown): string[] { const out: string[] = []; if (typeof value === 'string' || typeof value === 'number' || Array.isArray(value)) { collectVersions(value, out); return out; } if (isObj(value)) { const keys = ['versions', 'supportedPlayerVersions', 'supportedVersions', 'supported', 'playerVersions', 'approvedPlayerVersions', 'approvedPlayers', 'players', 'supportedPlayers']; for (const k of keys) { if (k in value) { for (const s of versionListFrom(value[k])) { out.push(s); } return out; } } collectVersions(value, out); } return out; }
function stringListFrom(value: unknown): string[] { const out: string[] = []; if (typeof value === 'string') { const t = value.trim(); if (t.length > 0) { out.push(t); } return out; } if (Array.isArray(value)) { for (const item of value) { for (const s of stringListFrom(item)) { out.push(s); } } return out; } if (isObj(value)) { const keys = ['id', 'projectId', 'name', 'value', 'version']; for (const k of keys) { const s = strVal(value[k]); if (s) { out.push(s); return out; } } } return out; }
function pathParts(p: unknown): { id: string | undefined; from: string | undefined; to: string | undefined } { if (!isObj(p)) { return { id: undefined, from: undefined, to: undefined }; } return { id: strVal(p.id) ?? strVal(p.pathId), from: strVal(p.from) ?? strVal(p.source) ?? strVal(p.start) ?? strVal(p.fromState), to: strVal(p.to) ?? strVal(p.target) ?? strVal(p.end) ?? strVal(p.toState) }; }
function pathKey(p: unknown): string { const q = pathParts(p); return (q.id ?? '') + '|' + (q.from ?? '') + '|' + (q.to ?? ''); }
function pathSetKey(list: unknown[]): string { return list.map(pathKey).sort().join(';'); }
function idListFrom(value: unknown): string[] { const out: string[] = []; for (const item of arrVal(value)) { if (typeof item === 'string') { const t = item.trim(); if (t.length > 0) { out.push(t); } continue; } if (isObj(item)) { const keys = ['id', 'stateId', 'state', 'name', 'drawingId', 'drawingID']; for (const k of keys) { const s = strVal(item[k]); if (s) { out.push(s); break; } } } } return out; }
const CANDIDATE_FIELDS = ['playerVersion', 'approvedPlayerVersion', 'compatiblePlayerVersion', 'previouslyApprovedPlayerVersion', 'selectedPlayerVersion', 'resolvedPlayerVersion', 'previousApprovedPlayer', 'priorApprovedPlayer', 'previouslyApprovedPlayer', 'approvedPlayer', 'approvedPlayers', 'previousApprovedPlayers', 'priorApprovedPlayers', 'previouslyApprovedPlayers', 'approvedPlayerVersions', 'playerVersions', 'compatiblePlayerVersions', 'players', 'supportedPlayer'];
function gatherCandidates(obj: AnyObj, out: string[], depth: number): void { if (depth > 3) { return; } for (const f of CANDIDATE_FIELDS) { if (f in obj) { collectVersions(obj[f], out); } } const nestedKeys = ['design', 'temporalDesign', 'previousVersion', 'priorVersion', 'previousApprovedManifest', 'priorApprovedManifest', 'approvedManifest', 'player', 'approvedPlayer']; for (const nk of nestedKeys) { const nv = obj[nk]; if (isObj(nv)) { gatherCandidates(nv, out, depth + 1); } else if (Array.isArray(nv)) { for (const item of nv) { if (isObj(item)) { gatherCandidates(item, out, depth + 1); } } } } }
export async function executeResolvePlayerAndComputeProjection(input: Record<string, unknown>): Promise<Record<string, unknown>> {
let root: AnyObj = isObj(input) ? input : {};
for (let i = 0; i < 3; i++) { if (root.validatedPaths !== undefined) { break; } let nxt: AnyObj | undefined; const wrapKeys = ['input', 'inputs', 'payload', 'data', 'args', 'parameters', 'body']; for (const wk of wrapKeys) { if (isObj(root[wk])) { nxt = root[wk] as AnyObj; break; } } if (!nxt) { break; } root = nxt; }
const validatedPathsRaw = root.validatedPaths;
if (!Array.isArray(validatedPathsRaw) || validatedPathsRaw.length === 0) { fail('MISSING_PATH_TARGET', 'validatedPaths is required and must be a non-empty array'); }
const priorRaw = root.priorApprovedManifest;
if (priorRaw === undefined || priorRaw === null) { fail('MISSING_COMPATIBLE_PLAYER', 'priorApprovedManifest is required'); }
let manifest: AnyObj = {};
if (Array.isArray(priorRaw)) { const firstObj = priorRaw.find((x) => isObj(x)) as AnyObj | undefined; if (firstObj) { manifest = firstObj; } else { manifest = { approvedPlayerVersions: priorRaw, players: priorRaw }; } } else if (isObj(priorRaw)) { manifest = priorRaw; } else if (typeof priorRaw === 'string') { manifest = { playerVersion: priorRaw }; }
const supportedRaw = root.supportedPlayerVersions;
const supported: string[] = []; for (const s of versionListFrom(supportedRaw)) { if (!supported.includes(s)) { supported.push(s); } }
const badText = (v: unknown, words: string[]): boolean => { const s = strVal(v); if (!s) { return false; } const l = s.toLowerCase(); return words.includes(l); };
if (manifest.authorized === false || manifest.isAuthorized === false || manifest.unauthorized === true || manifest.unauthorizedProjectOrVersion === true) { fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'project or version is not authorized'); }
const authWords = ['unauthorized', 'not-authorized', 'not_authorized', 'denied', 'revoked'];
const authFields = ['authorizationStatus', 'authorization', 'approvalStatus', 'status'];
for (const f of authFields) { if (badText(manifest[f], authWords) || badText(root[f], authWords)) { fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'project or version is not authorized'); } }
const projectId = strVal(root.projectId) ?? strVal(root.project) ?? strVal(manifest.projectId) ?? strVal(manifest.project) ?? strVal(manifest.project_id) ?? (isObj(manifest.design) ? strVal(manifest.design.projectId) : undefined);
const designVersion = strVal(manifest.designVersion) ?? strVal(manifest.version) ?? strVal(root.designVersion) ?? strVal(root.version);
let authorizedProjects: string[] = [];
let authorizedVersions: string[] = [];
const sources: AnyObj[] = [root, manifest];
for (const src of sources) { for (const f of ['authorizedProjects', 'allowedProjects', 'authorizedProjectIds', 'allowedProjectIds']) { authorizedProjects = authorizedProjects.concat(stringListFrom(src[f])); } for (const f of ['authorizedVersions', 'allowedVersions', 'authorizedDesignVersions', 'allowedDesignVersions']) { authorizedVersions = authorizedVersions.concat(stringListFrom(src[f])); } }
if (projectId && authorizedProjects.length > 0 && !authorizedProjects.includes(projectId)) { fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'project is not authorized: ' + projectId); }
if (designVersion && authorizedVersions.length > 0 && !containsVersion(authorizedVersions, designVersion)) { fail('UNAUTHORIZED_PROJECT_OR_VERSION', 'version is not authorized: ' + designVersion); }
const edgeList: Edge[] = [];
const adj = new Map<string, string[]>();
const fromSet = new Set<string>(); const toSet = new Set<string>();
validatedPathsRaw.forEach((p: unknown, idx: number) => { const q = pathParts(p); if (q.from && q.to) { const e: Edge = { id: q.id ?? ('path-' + String(idx + 1)), from: q.from, to: q.to, raw: isObj(p) ? p : {} }; edgeList.push(e); fromSet.add(e.from); toSet.add(e.to); const cur = adj.get(e.from) ?? []; cur.push(e.to); adj.set(e.from, cur); } });
for (const e of edgeList) { if (e.from === e.to) { fail('PATH_LOOP', 'path loop detected at ' + e.from); } }
const color = new Map<string, number>();
function visit(n: string): boolean { color.set(n, 1); const nexts = adj.get(n) ?? []; for (const nx of nexts) { const c = color.get(nx) ?? 0; if (c === 1) { return true; } if (c === 0 && visit(nx)) { return true; } } color.set(n, 2); return false; }
const allNodes: string[] = []; for (const e of edgeList) { if (!allNodes.includes(e.from)) { allNodes.push(e.from); } if (!allNodes.includes(e.to)) { allNodes.push(e.to); } }
for (const n of allNodes) { if ((color.get(n) ?? 0) === 0 && visit(n)) { fail('PATH_LOOP', 'path loop detected at ' + n); } }
validatedPathsRaw.forEach((p: unknown, idx: number) => { if (!isObj(p)) { fail('MISSING_PATH_TARGET', 'validated path at index ' + String(idx) + ' is not an object'); } const q = pathParts(p); if (!q.from || !q.to) { fail('MISSING_PATH_TARGET', 'validated path ' + (q.id ?? String(idx + 1)) + ' is missing a target'); } });
const knownStates = idListFrom(manifest.states);
if (knownStates.length > 0) { const ks = new Set(knownStates); for (const node of allNodes) { const intermediate = fromSet.has(node) && toSet.has(node); if (intermediate && !ks.has(node)) { fail('MISSING_PATH_TARGET', 'path target state is missing: ' + node); } } }
let requiredStates: string[] = []; for (const src of sources) { requiredStates = requiredStates.concat(stringListFrom(src.requiredStates)); }
if (requiredStates.length > 0) { const rs = new Set(requiredStates); for (const node of allNodes) { if (!rs.has(node)) { fail('MISSING_PATH_TARGET', 'required path target state is missing: ' + node); } } }
let drawingsList: unknown[] | undefined; let drawingsIsArray = false;
if (Array.isArray(manifest.drawings)) { drawingsList = manifest.drawings; drawingsIsArray = true; } else if (Array.isArray(manifest.drawingList)) { drawingsList = manifest.drawingList; drawingsIsArray = true; } else if (Array.isArray(root.drawings)) { drawingsList = root.drawings; drawingsIsArray = true; } else if (isObj(manifest.drawing) || strVal(manifest.drawing)) { drawingsList = [manifest.drawing]; drawingsIsArray = true; } else if ('drawings' in manifest || 'drawing' in manifest) { drawingsList = []; drawingsIsArray = true; }
const drawingSet = new Set(idListFrom(drawingsList));
const requiredDrawings: string[] = [];
const pushReq = (s: string | undefined): void => { if (s && !requiredDrawings.includes(s)) { requiredDrawings.push(s); } };
for (const src of sources) { for (const s of stringListFrom(src.requiredDrawings)) { pushReq(s); } for (const s of stringListFrom(src.requiredDrawing)) { pushReq(s); } }
for (const s of arrVal(manifest.states)) { if (isObj(s)) { pushReq(strVal(s.drawingId) ?? strVal(s.drawingID) ?? strVal(s.drawingRef)); if (isObj(s.drawing)) { pushReq(strVal(s.drawing.id)); } } }
for (const p of validatedPathsRaw) { if (isObj(p)) { pushReq(strVal(p.drawingId) ?? strVal(p.drawingID)); } }
const drawingAbsent = manifest.absentDrawing === true || manifest.drawingAbsent === true || manifest.hasRequiredDrawing === false || manifest.hasDrawing === false || badText(manifest.drawingStatus, ['absent', 'missing']) || badText(manifest.drawingState, ['absent', 'missing']);
if (drawingAbsent) { fail('ABSENT_DRAWING', 'a required drawing is absent'); }
if (requiredDrawings.length > 0) { if (drawingsIsArray) { for (const r of requiredDrawings) { if (!drawingSet.has(r)) { fail('ABSENT_DRAWING', 'required drawing is absent: ' + r); } } } else if ('requiredDrawings' in manifest || 'requiredDrawing' in manifest || 'requiredDrawings' in root || 'requiredDrawing' in root) { fail('ABSENT_DRAWING', 'required drawing is absent'); } }
if (supported.length === 0) { fail('MISSING_COMPATIBLE_PLAYER', 'supportedPlayerVersions is required'); }
const candRaw: string[] = []; gatherCandidates(manifest, candRaw, 0); gatherCandidates(root, candRaw, 0);
const candidates: string[] = []; for (const c of candRaw) { if (!candidates.includes(c)) { candidates.push(c); } }
let playerVersion: string | undefined;
for (const c of candidates) { const match = supported.find((s) => normVersion(s) === normVersion(c)); if (match) { playerVersion = match; break; } }
if (!playerVersion) { fail('MISSING_COMPATIBLE_PLAYER', 'no compatible previously approved player exists for the supported player versions'); }
if (manifest.receiptMismatch === true || badText(manifest.receiptStatus, ['mismatch', 'mismatched', 'invalid'])) { fail('RECEIPT_MISMATCH', 'prior approved manifest receipt does not match validatedPaths'); }
const receiptArrayFields = ['validatedPaths', 'receiptPaths', 'validatedPathList', 'receiptValidatedPaths'];
for (const f of receiptArrayFields) { if (Array.isArray(manifest[f]) && pathSetKey(manifest[f] as unknown[]) !== pathSetKey(validatedPathsRaw)) { fail('RECEIPT_MISMATCH', 'prior approved manifest receipt does not match validatedPaths'); } }
const receiptIdFields = ['pathIds', 'validatedPathIds', 'receiptPathIds'];
const currentIds = validatedPathsRaw.map((p: unknown) => pathParts(p).id ?? '').filter((x: string) => x.length > 0).sort();
for (const f of receiptIdFields) { if (Array.isArray(manifest[f])) { const ids = stringListFrom(manifest[f]).sort(); if (ids.join(',') !== currentIds.join(',')) { fail('RECEIPT_MISMATCH', 'prior approved manifest path receipt does not match validatedPaths'); } } }
const receiptPairs: [unknown, unknown][] = [[manifest.receipt, manifest.expectedReceipt], [manifest.receipt, manifest.computedReceipt], [manifest.pathsReceipt, manifest.receipt], [manifest.validatedPathsReceipt, manifest.receipt]];
for (const pair of receiptPairs) { const a = strVal(pair[0]); const b = strVal(pair[1]); if (a && b && a !== b) { fail('RECEIPT_MISMATCH', 'prior approved manifest receipt does not match validatedPaths'); } }
if (isObj(manifest.receipt)) { const r = manifest.receipt as AnyObj; if (Array.isArray(r.validatedPaths) && pathSetKey(r.validatedPaths as unknown[]) !== pathSetKey(validatedPathsRaw)) { fail('RECEIPT_MISMATCH', 'prior approved manifest receipt does not match validatedPaths'); } const ra = strVal(r.hash) ?? strVal(r.receipt); const rb = strVal(r.expectedHash) ?? strVal(r.expectedReceipt); if (ra && rb && ra !== rb) { fail('RECEIPT_MISMATCH', 'prior approved manifest receipt does not match validatedPaths'); } }
const orderedNodes: string[] = []; const seenNode = new Set<string>(); const queue: string[] = [];
for (const e of edgeList) { if (!toSet.has(e.from) && !queue.includes(e.from)) { queue.push(e.from); } }
let qi = 0; while (qi < queue.length) { const n = queue[qi]; qi++; if (seenNode.has(n)) { continue; } seenNode.add(n); orderedNodes.push(n); for (const nx of adj.get(n) ?? []) { if (!seenNode.has(nx) && !queue.includes(nx)) { queue.push(nx); } } }
for (const n of allNodes) { if (!seenNode.has(n)) { seenNode.add(n); orderedNodes.push(n); } }
const statesOut: AnyObj[] = []; const seenState = new Set<string>();
for (const s of arrVal(manifest.states)) { let sid: string | undefined; if (typeof s === 'string') { sid = strVal(s); } else if (isObj(s)) { sid = strVal(s.id) ?? strVal(s.stateId) ?? strVal(s.state) ?? strVal(s.name); } if (sid && !seenState.has(sid)) { seenState.add(sid); if (isObj(s)) { const c = clone(s) as AnyObj; c.id = sid; statesOut.push(c); } else { statesOut.push({ id: sid }); } } }
for (const n of orderedNodes) { if (!seenState.has(n)) { seenState.add(n); statesOut.push({ id: n }); } }
let conversationsOut: AnyObj[] = [];
const convSource: unknown[] | undefined = Array.isArray(manifest.conversations) ? manifest.conversations : Array.isArray(root.conversations) ? root.conversations : undefined;
if (convSource && convSource.length > 0) { conversationsOut = convSource.map((c: unknown, idx: number) => isObj(c) ? (clone(c) as AnyObj) : { id: String(c), index: idx }); } else { conversationsOut = edgeList.map((e) => ({ id: 'conversation-' + e.id, pathId: e.id, from: e.from, to: e.to, state: e.from })); }
let overlaysOut: AnyObj[] = [];
const ovSource: unknown = manifest.overlays ?? root.overlays ?? manifest.overlay ?? root.overlay;
if (Array.isArray(ovSource)) { overlaysOut = ovSource.map((o: unknown, idx: number) => isObj(o) ? (clone(o) as AnyObj) : { id: String(o), index: idx }); } else if (isObj(ovSource)) { overlaysOut = [clone(ovSource) as AnyObj]; }
if (overlaysOut.length === 0) { for (const st of statesOut) { const ov = st.overlay; if (isObj(ov)) { const c = clone(ov) as AnyObj; if (!strVal(c.state)) { c.state = st.id; } overlaysOut.push(c); } else if (strVal(ov)) { overlaysOut.push({ id: strVal(ov) as string, state: st.id }); } } }
const options: AnyObj = {}; const mergeObj = (v: unknown): void => { if (isObj(v)) { for (const k of Object.keys(v)) { options[k] = clone(v[k]); } } };
mergeObj(manifest.options); mergeObj(manifest.playbackOptions); mergeObj(root.options); mergeObj(root.playbackOptions);
const rawTime: unknown = root.time ?? manifest.time ?? root.currentTime ?? manifest.currentTime ?? root.playbackTime ?? manifest.playbackTime ?? root.elapsedTime ?? manifest.elapsedTime ?? 0;
const timeNum = numVal(rawTime); const durationNum = numVal(manifest.duration) ?? numVal(root.duration) ?? numVal(options.duration); const segmentDuration = numVal(options.segmentDuration) ?? numVal(options.secondsPerState) ?? numVal(manifest.segmentDuration) ?? numVal(root.segmentDuration);
const indexByTime = (len: number): number => { if (len <= 0) { return 0; } if (timeNum === undefined) { return 0; } let idx = 0; if (segmentDuration !== undefined && segmentDuration > 0) { idx = Math.floor(timeNum / segmentDuration); } else if (durationNum !== undefined && durationNum > 0 && timeNum >= 0 && timeNum <= durationNum) { idx = Math.floor((timeNum / durationNum) * len); } if (idx < 0) { idx = 0; } if (idx >= len) { idx = len - 1; } return idx; };
let selectedConv: AnyObj | undefined;
const explicitObjs: unknown[] = [root.selectedConversation, manifest.selectedConversation, isObj(root.playbackSelection) ? root.playbackSelection.conversation : undefined, isObj(manifest.playbackSelection) ? manifest.playbackSelection.conversation : undefined, isObj(root.playback) ? root.playback.conversation : undefined, isObj(manifest.playback) ? manifest.playback.conversation : undefined];
for (const c of explicitObjs) { if (isObj(c)) { selectedConv = clone(c) as AnyObj; break; } }
if (!selectedConv) { const explicitIds: string[] = []; const idSources: AnyObj[] = [root, manifest]; for (const src of idSources) { for (const f of ['selectedConversationId', 'conversationId', 'currentConversationId']) { const s = strVal(src[f]); if (s) { explicitIds.push(s); } } const pb = isObj(src.playbackSelection) ? src.playbackSelection : undefined; if (pb) { const s = strVal(pb.conversationId); if (s) { explicitIds.push(s); } } } for (const eid of explicitIds) { const found = conversationsOut.find((c) => (strVal(c.id) ?? strVal(c.conversationId)) === eid); if (found) { selectedConv = found; break; } } }
if (!selectedConv && conversationsOut.length > 0) { selectedConv = conversationsOut[indexByTime(conversationsOut.length)]; }
const selId = selectedConv ? (strVal(selectedConv.id) ?? strVal(selectedConv.conversationId)) : undefined;
let convIdx = selId ? conversationsOut.findIndex((c) => (strVal(c.id) ?? strVal(c.conversationId)) === selId) : -1;
if (convIdx < 0) { convIdx = indexByTime(conversationsOut.length); }
const matchedPath = edgeList.find((e) => !!selectedConv && strVal(selectedConv.pathId) === e.id) ?? edgeList.find((e) => !!selectedConv && strVal(selectedConv.from) === e.from && strVal(selectedConv.to) === e.to) ?? edgeList[convIdx];
const stateByTime = statesOut[indexByTime(statesOut.length)];
const chosenStateId = timeNum !== undefined ? strVal(stateByTime?.id) : (selectedConv ? (strVal(selectedConv.state) ?? strVal(selectedConv.from)) : undefined);
const stateId = chosenStateId ?? strVal(stateByTime?.id) ?? strVal(statesOut[0]?.id) ?? null;
const playbackSelection: AnyObj = { conversationId: selId ?? null, conversation: selectedConv ?? null, state: stateId, stateId: stateId, from: selectedConv ? (strVal(selectedConv.from) ?? matchedPath?.from ?? null) : (matchedPath?.from ?? null), to: selectedConv ? (strVal(selectedConv.to) ?? matchedPath?.to ?? null) : (matchedPath?.to ?? null), pathId: matchedPath ? matchedPath.id : null, time: rawTime, options: clone(options) };
const priorPathsPresent = 'paths' in manifest || 'previousPaths' in manifest || 'priorPaths' in manifest || 'previousVersionPaths' in manifest;
const priorPathsRaw: unknown[] = Array.isArray(manifest.paths) ? manifest.paths : Array.isArray(manifest.previousPaths) ? manifest.previousPaths : Array.isArray(manifest.priorPaths) ? manifest.priorPaths : Array.isArray(manifest.previousVersionPaths) ? manifest.previousVersionPaths : [];
const canon = (p: unknown): AnyObj => { const q = pathParts(p); return { id: q.id ?? '', from: q.from ?? '', to: q.to ?? '' }; };
const currentCanon = validatedPathsRaw.map(canon); const priorCanon = priorPathsRaw.map(canon);
const priorById = new Map<string, AnyObj>(); for (const p of priorCanon) { priorById.set(String(p.id), p); }
const currentById = new Map<string, AnyObj>(); for (const p of currentCanon) { currentById.set(String(p.id), p); }
const addedPaths: AnyObj[] = []; const removedPaths: AnyObj[] = []; const changedPaths: AnyObj[] = [];
if (priorPathsPresent) { for (const p of currentCanon) { const prior = priorById.get(String(p.id)); if (!prior) { addedPaths.push(p); } else if (prior.from !== p.from || prior.to !== p.to) { changedPaths.push({ id: p.id, previous: prior, prior: prior, current: p }); } } for (const p of priorCanon) { if (!currentById.has(String(p.id))) { removedPaths.push(p); } } }
const changes: string[] = []; for (const p of addedPaths) { changes.push('added path ' + String(p.id)); } for (const p of removedPaths) { changes.push('removed path ' + String(p.id)); } for (const p of changedPaths) { changes.push('changed path ' + String(p.id)); }
const differences: AnyObj = { addedPaths: addedPaths, removedPaths: removedPaths, changedPaths: changedPaths, added: addedPaths, removed: removedPaths, changed: changedPaths };
const kind = strVal(manifest.kind) ?? strVal(root.kind) ?? 'temporal-design';
const name = strVal(manifest.name) ?? strVal(manifest.designName) ?? strVal(manifest.title) ?? strVal(manifest.projectName) ?? strVal(root.name) ?? projectId ?? 'temporal-design';
const pathsOut = validatedPathsRaw.map((p: unknown) => isObj(p) ? (clone(p) as AnyObj) : canon(p));
const projection: AnyObj = { kind: kind, name: name, playerVersion: playerVersion, approvedPlayerVersion: playerVersion, projectId: projectId ?? null, version: designVersion ?? null, designVersion: designVersion ?? null, conversations: conversationsOut, states: statesOut, overlays: overlaysOut, overlay: overlaysOut.length > 0 ? overlaysOut[0] : null, conversation: selectedConv ?? null, paths: pathsOut, playbackSelection: playbackSelection, playback: playbackSelection, options: options, time: rawTime, differences: differences, diff: differences, changes: changes };
return { projection: projection };
}