type R = Record<string, unknown>;
const DECLARED = ['COMPUTER_OFFLINE', 'PAUSE_NOT_DELIVERED', 'UNAUTHORIZED_SCOPED_ACCESS'];
function rec(v: unknown): R | null { return v && typeof v === 'object' && !Array.isArray(v) ? (v as R) : null; }
function txt(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }
function fail(code: string, msg: string): Error { const e = new Error(msg) as Error & { code: string }; e.code = code; return e; }
function rev(v: unknown): number { const n = typeof v === 'string' ? Number(v) : (v as number); return typeof n === 'number' && Number.isFinite(n) ? n : 1; }
function verb(raw: string): string { const s = raw.toLowerCase(); if (s === 'pause' || s === 'paused' || s === 'pausing') return 'pause'; if (s === 'drain' || s === 'draining') return 'drain'; if (s === 'resume' || s === 'resumed' || s === 'resuming' || s === 'unpause') return 'resume'; return ''; }
function stateOf(r: R): string { return (txt(r.status) || txt(r.state)).toLowerCase(); }
function offlineOf(r: R): boolean { const s = stateOf(r); if (s === 'paused' || s === 'draining') return false; if (s === 'offline' || s === 'unavailable' || s === 'error') return true; if (r.online === false) return true; if (!s && r.online !== true && r.takesWork === false) return true; return false; }
export async function executePrepareControlIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const src = rec(input);
if (!src) throw fail('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped control intent input is missing.');
const acts = src.$actions;
if (Array.isArray(acts)) { for (const a of acts) { const ar = rec(a); const c = ar ? txt(ar.code) : ''; if (DECLARED.includes(c)) throw fail(c, (ar && txt(ar.message)) || 'Scoped action failed.'); if (ar && ar.fatal === true) throw fail('PAUSE_NOT_DELIVERED', 'Scoped action failed before intent delivery.'); } }
if (src.authorized === false || src.scopedAccess === false || txt(src.access).toLowerCase() === 'unauthorized' || txt(src.scope).toLowerCase() === 'unauthorized') throw fail('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was not authorized for control intents.');
let raw: unknown = src['pause, drain or resume'];
if (raw === undefined) raw = src.pause !== undefined ? src.pause : src.drain !== undefined ? src.drain : src.resume !== undefined ? src.resume : undefined;
if (raw === undefined) raw = src.action !== undefined ? src.action : src.intent !== undefined ? src.intent : src.controlIntent !== undefined ? src.controlIntent : src['control-intent'] !== undefined ? src['control-intent'] : src.control !== undefined ? src.control : src.operation !== undefined ? src.operation : src.command;
if (raw === true) raw = src.pause === true ? 'pause' : src.drain === true ? 'drain' : src.resume === true ? 'resume' : '';
type Req = { action: string; target: string; expected: unknown; key: string };
const reqs: Req[] = [];
const addReq = (item: unknown): void => { const r = rec(item); let a = ''; let target = ''; let expected: unknown = undefined; let key = ''; if (typeof item === 'string') { const parts = item.split(/[:\s,]+/).filter(Boolean); a = verb(parts[0] || ''); target = parts[1] || ''; } else if (r) { a = verb(txt(r.type) || txt(r.action) || txt(r.kind) || txt(r.intent) || txt(r.operation)); target = txt(r.computerId) || txt(r.targetId) || txt(r.target) || txt(r.id) || txt(r.hostname); expected = r.expectedRevision !== undefined ? r.expectedRevision : r.revision !== undefined ? r.revision : r.baseRevision; key = txt(r.idempotencyKey) || txt(r.idempotentKey); } if (!a) throw fail('PAUSE_NOT_DELIVERED', 'A pause, drain or resume intent is missing or unsupported.'); reqs.push({ action: a, target, expected, key }); };
if (Array.isArray(raw)) { if (!raw.length) throw fail('PAUSE_NOT_DELIVERED', 'No control intent was supplied.'); raw.forEach(addReq); } else addReq(raw);
const rawAvail: unknown = src.availability !== undefined ? src.availability : src.computers !== undefined ? src.computers : src.targets !== undefined ? src.targets : src.scopedResults !== undefined ? src.scopedResults : src.results;
if (!Array.isArray(rawAvail) || !rawAvail.length) throw fail('COMPUTER_OFFLINE', 'No scoped computer availability was supplied.');
type Pc = { id: string; item: R; revision: number; state: string; offline: boolean };
const pcs: Pc[] = [];
for (const it of rawAvail) { const r = rec(it); if (!r) continue; const id = txt(r.id) || txt(r.computerId) || txt(r.targetId) || txt(r.hostname); if (!id) continue; pcs.push({ id, item: r, revision: rev(r.revision !== undefined ? r.revision : r.rev !== undefined ? r.rev : r.version !== undefined ? r.version : 1), state: stateOf(r) || (r.online === true ? 'online' : 'unknown'), offline: offlineOf(r) }); }
if (!pcs.length) throw fail('COMPUTER_OFFLINE', 'No scoped computer availability was supplied.');
const intents: R[] = [];
const seen = new Set<string>();
let sawOffline = false;
for (const q of reqs) { const targets = q.target ? pcs.filter((p) => p.id === q.target || txt(p.item.hostname) === q.target) : pcs; if (q.target && !targets.length) throw fail('COMPUTER_OFFLINE', 'Target computer is not in the scoped availability results.'); for (const p of targets) { if (p.item.authorized === false || p.item.scoped === false || txt(p.item.access).toLowerCase() === 'unauthorized') throw fail('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was not authorized for this computer.'); if (p.offline) { sawOffline = true; continue; } if (q.expected !== undefined && rev(q.expected) !== p.revision) throw fail('PAUSE_NOT_DELIVERED', 'Revision mismatch; retry with the current revision.'); const term = q.action === 'pause' ? 'paused' : q.action === 'drain' ? 'draining' : 'online'; const key = q.key ? (targets.length > 1 ? q.key + ':' + p.id : q.key) : 'computersfactory:' + q.action + ':' + p.id + ':r' + p.revision; if (seen.has(key)) continue; seen.add(key); const one: R = { id: 'intent:' + key, type: q.action, kind: q.action, action: q.action, intent: q.action, computerId: p.id, targetId: p.id, revision: p.revision, expectedRevision: p.revision, baseRevision: p.revision, idempotencyKey: key, idempotentKey: key, fromState: p.state, state: term, targetState: term, terminalState: term, status: 'prepared', delivery: 'scoped-adapter', scoped: true, authorized: true, retryable: true, maxRetries: 3 }; const hn = txt(p.item.hostname); if (hn) one.hostname = hn; const nm = txt(p.item.name); if (nm) one.name = nm; intents.push(one); } }
if (!intents.length) { if (sawOffline) throw fail('COMPUTER_OFFLINE', 'Target computer is offline.'); throw fail('PAUSE_NOT_DELIVERED', 'Control intent could not be prepared for delivery.'); }
return { 'control-intents': intents };
}