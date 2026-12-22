export async function executeCompareWithMain(input: Record<string, unknown>): Promise<Record<string, unknown>> {
let comparedWith: unknown = null;
try {
const root: Record<string, unknown> = (input && typeof input === 'object') ? input : {};
const changeRaw = root['change'];
if (changeRaw && typeof changeRaw === 'object' && !Array.isArray(changeRaw)) { const bc = (changeRaw as Record<string, unknown>)['baseCommit']; comparedWith = bc === undefined ? null : bc; }
const reqRaw = root['validated-request'];
const req: Record<string, unknown> = (reqRaw && typeof reqRaw === 'object' && !Array.isArray(reqRaw)) ? reqRaw as Record<string, unknown> : {};
const targetsRaw = req['targets'];
const targets: string[] = Array.isArray(targetsRaw) ? targetsRaw.filter((x) => typeof x === 'string') as string[] : [];
const acceptTolerances = req['acceptTolerances'] === true;
const entry = (id: string, reason: string, match: number | null, baseMatch: number | null) => ({ id, reason, match, baseMatch });
const blockedWith = (b: unknown[]) => ({ comparison: { status: 'blocked', blocking: b, known: [], tolerated: [], comparedWith } });
const receiptRaw = root['unit-receipt'];
if (!receiptRaw || typeof receiptRaw !== 'object' || Array.isArray(receiptRaw)) return blockedWith([entry('unit-engine', 'The unit receipt could not be read', null, null)]);
const receipt = receiptRaw as Record<string, unknown>;
const receiptStatus = receipt['status'];
if (receiptStatus !== 'skipped' && receiptStatus !== 'failed' && receiptStatus !== 'completed') return blockedWith([entry('unit-engine', 'The unit receipt could not be read', null, null)]);
if (receiptStatus === 'skipped') { const b = targets.map((t) => entry(t, 'Targeted part was not measured', null, null)); return { comparison: { status: b.length ? 'blocked' : 'clear', blocking: b, known: [], tolerated: [], comparedWith } }; }
if (receiptStatus === 'failed') { const r = receipt['reason']; return blockedWith([entry('unit-engine', typeof r === 'string' && r.length ? r : 'The unit receipt could not be read', null, null)]); }
const rowsRaw = receipt['rows'];
const baselineRaw = receipt['baseline'];
const missingRaw = receipt['missing'];
if (!Array.isArray(rowsRaw) || !Array.isArray(baselineRaw) || !Array.isArray(missingRaw)) return blockedWith([entry('unit-engine', 'The unit receipt could not be read', null, null)]);
type Row = Record<string, unknown>;
const isRec = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const hasId = (v: unknown): v is Row => isRec(v) && typeof v['id'] === 'string' && (v['id'] as string).length > 0;
const errOf = (row: Row): string | null => { const e = row['error']; return typeof e === 'string' && e.length > 0 ? e : null; };
const matchOf = (row: Row): number | null => { const m = row['match']; return typeof m === 'number' && Number.isFinite(m) ? m : null; };
const validBaseline = baselineRaw.filter(hasId);
const blocking: { e: ReturnType<typeof entry>; row: Row | null; never: boolean }[] = [];
const known: Record<string, unknown>[] = [];
const notInPrototype: Record<string, unknown>[] = [];
const notApplicable: Record<string, unknown>[] = [];
const blockingParts = new Set<string>();
const isVisual = (row: Row) => row['kind'] === 'visual';
const isTargeted = (row: Row) => isVisual(row) && typeof row['part'] === 'string' && targets.includes(row['part'] as string);
const pushBlock = (id: string, reason: string, match: number | null, baseMatch: number | null, row: Row | null, never: boolean) => { blocking.push({ e: entry(id, reason, match, baseMatch), row, never }); if (row && isVisual(row) && typeof row['part'] === 'string') blockingParts.add(row['part'] as string); };
const pushKnown = (row: Row, base: Row | null, reason: string) => { const k: Record<string, unknown> = { id: row['id'] as string, reason, match: matchOf(row), baseMatch: base ? matchOf(base) : null }; const re = errOf(row); const be = base ? errOf(base) : null; if (re && be && re !== be) k['baseReason'] = be; known.push(k); };
const baseFor = (row: Row): Row | null => { for (const b of validBaseline) { if (b['id'] === row['id'] && b['host'] === row['host']) return b; } return null; };
const measuredBase = (row: Row): Row | null => { for (const b of validBaseline) { if (b['id'] === row['id'] && matchOf(b) !== null) return b; } return null; };
const otherHostBase = (row: Row): Row | null => { for (const b of validBaseline) { if (b['id'] === row['id'] && b['host'] !== row['host']) return b; } return null; };
if (baselineRaw.some((b) => !hasId(b))) pushBlock('unknown', 'A base result could not be read', null, null, null, false);
for (const raw of rowsRaw) {
if (!hasId(raw)) { pushBlock('unknown', 'A result could not be read', null, null, null, false); continue; }
const row = raw;
const id = row['id'] as string;
const error = errOf(row);
const match = matchOf(row);
const base = baseFor(row);
const baseMatch = base ? matchOf(base) : null;
const failing = !!error || row['designPassed'] === false;
const visual = isVisual(row);
const targeted = isTargeted(row);
if (error && /cancel|abort|timed out|interrupted/i.test(error)) { pushBlock(id, error, match, baseMatch, row, false); continue; }
const gap = row['gap'];
if (visual && gap !== null && gap !== undefined && !error && match === null) {
if (isRec(gap) && (gap['kind'] === 'not-in-prototype' || gap['kind'] === 'not-applicable') && typeof gap['reason'] === 'string' && (gap['reason'] as string).trim().length > 0) { const item = { id, part: row['part'] ?? null, state: row['state'] ?? null, reason: gap['reason'] as string }; if (gap['kind'] === 'not-in-prototype') notInPrototype.push(item); else notApplicable.push(item); } else pushBlock(id, 'A result could not be read', null, baseMatch, row, false);
continue;
}
if (targeted && match !== null && row['designPassed'] !== true) { pushBlock(id, 'Targeted part is below its design target', match, baseMatch, row, false); continue; }
if (visual && match === null) { const mb = measuredBase(row); if (mb) { let reason: string; if (error && error.includes('Missing prototype reference')) reason = 'The prototype reference is missing but the base was measured'; else if (!error) reason = 'Measured on the base but not now'; else reason = error; pushBlock(id, reason, null, matchOf(mb), row, false); continue; } }
if (visual && !targeted && !base) { const ob = otherHostBase(row); if (ob) { pushBlock(id, 'Measured on another host', match, matchOf(ob), row, false); continue; } }
if (visual && match !== null && error) { const proto = error === 'Prototype target not reached' && row['designPassed'] === false; let never = false; if (!proto) { if (base) { if (!errOf(base)) never = true; } else if (row['designPassed'] !== false) never = true; } if (never) { pushBlock(id, error, match, baseMatch, row, true); continue; } }
if (targeted) {
if (match !== null) continue;
if (!error) continue;
if (error.includes('Missing prototype reference') && base && matchOf(base) === null && errOf(base)) { pushKnown(row, base, error); continue; }
pushBlock(id, error, null, baseMatch, row, false);
continue;
}
if (visual) {
if (match === null) {
if (!failing) continue;
if (base && matchOf(base) === null && errOf(base)) { pushKnown(row, base, error ?? 'Failed design check'); continue; }
pushBlock(id, error ?? 'Failed design check', null, baseMatch, row, false);
continue;
}
if (base && matchOf(base) !== null) {
const bm = matchOf(base) as number;
if (base['designPassed'] === true && row['designPassed'] !== true) { pushBlock(id, 'Passed on the base and fails now', match, bm, row, false); continue; }
if (bm - match > 0.5) { pushBlock(id, 'Scores lower than the base', match, bm, row, false); continue; }
if (failing) pushKnown(row, base, error ?? 'Failed design check');
continue;
}
if (failing) pushKnown(row, base, error ?? 'Failed design check');
continue;
}
if (!error) continue;
if (base && errOf(base)) { pushKnown(row, base, error); continue; }
pushBlock(id, error, match, baseMatch, row, false);
}
for (const m of missingRaw) {
if (typeof m === 'string' && m.length > 0) pushBlock(m, 'No result was returned', null, null, null, false);
else pushBlock('unknown', 'A missing result could not be read', null, null, null, false);
}
for (const t of targets) {
let hasMeasured = false;
for (const raw of rowsRaw) { if (hasId(raw) && isVisual(raw) && raw['part'] === t && matchOf(raw) !== null) hasMeasured = true; }
if (!hasMeasured && !blockingParts.has(t)) pushBlock(t, 'Targeted part was not measured', null, null, null, false);
}
const finalBlocking: ReturnType<typeof entry>[] = [];
const tolerated: string[] = [];
for (const item of blocking) {
if (acceptTolerances && item.row && isVisual(item.row) && matchOf(item.row) !== null && !isTargeted(item.row) && !item.never) tolerated.push(item.e.id);
else finalBlocking.push(item.e);
}
const comparison: Record<string, unknown> = { status: finalBlocking.length ? 'blocked' : 'clear', blocking: finalBlocking, known, tolerated, comparedWith };
if (notInPrototype.length) comparison['notInPrototype'] = notInPrototype;
if (notApplicable.length) comparison['notApplicable'] = notApplicable;
return { comparison };
} catch {
return { comparison: { status: 'blocked', blocking: [{ id: 'unit-engine', reason: 'The results could not be compared', match: null, baseMatch: null }], known: [], tolerated: [], comparedWith } };
}
}
