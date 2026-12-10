export async function executeRecordOutcome(input: Record<string, unknown>, deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const allowed = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
const fail = (code: string, message: string): Error => { const err = new Error(message) as Error & { code: string }; err.code = code; return err; };
const wrap = (e: unknown): Error => { const c = (e as { code?: unknown } | null)?.code; if (e instanceof Error && typeof c === 'string' && allowed.indexOf(c) >= 0) return e; const err = new Error(e instanceof Error ? e.message : 'outside action failed') as Error & { code: string }; err.code = 'INVALID_REQUEST'; return err; };
const rec = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const txt = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const numFrom = (r: Record<string, unknown>, keys: string[]): number | null => { for (const k of keys) { const v = r[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; } return null; };
if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('INVALID_REQUEST', 'input is missing');
if (!deps || typeof deps.fs !== 'function' || typeof deps.git !== 'function') throw fail('INVALID_REQUEST', 'deps are missing');
const tfrRaw = input['test-factory-result'];
const receiptRaw = input['build-receipt'];
const itemRaw = input['item'];
const kindRaw = input['kind'];
if (tfrRaw === undefined || tfrRaw === null) throw fail('INVALID_REQUEST', 'test-factory-result is missing');
if (receiptRaw === undefined || receiptRaw === null) throw fail('INVALID_REQUEST', 'build-receipt is missing');
if (itemRaw === undefined || itemRaw === null) throw fail('INVALID_REQUEST', 'item is missing');
if (kindRaw === undefined || kindRaw === null) throw fail('INVALID_REQUEST', 'kind is missing');
const tfr = rec(tfrRaw);
if (!tfr) throw fail('INVALID_REQUEST', 'test-factory-result must be an object');
if (tfr.ok === false || tfr.passed === false || txt(tfr.status).toLowerCase() === 'failed') throw fail('TEST_FACTORY_FAILED', 'test factory failed');
let itemId = '';
let itemRec: Record<string, unknown> | null = null;
if (typeof itemRaw === 'string') { itemId = itemRaw.trim(); if (!itemId) throw fail('ITEM_NOT_FOUND', 'item not found'); } else { itemRec = rec(itemRaw); if (!itemRec) throw fail('INVALID_REQUEST', 'item must be a string or object'); if (Object.keys(itemRec).length === 0) throw fail('ITEM_NOT_FOUND', 'item not found'); itemId = txt(itemRec.id) || txt(itemRec.itemId) || txt(itemRec.item) || txt(itemRec.name) || txt(itemRec.slug) || txt(itemRec.key) || txt(itemRec.title) || txt(itemRec.target) || txt(tfr.target); if (!itemId) throw fail('ITEM_NOT_FOUND', 'item not found'); }
let kindStr = '';
if (typeof kindRaw === 'string') kindStr = kindRaw.trim(); else if (typeof kindRaw === 'number') kindStr = String(kindRaw); else { const kr = rec(kindRaw); if (kr) kindStr = txt(kr.kind) || txt(kr.name) || txt(kr.type) || txt(kr.id); }
if (!kindStr) throw fail('INVALID_REQUEST', 'kind is missing');
let receiptRec: Record<string, unknown> = {};
if (typeof receiptRaw === 'string') { const s = receiptRaw.trim(); if (!s) throw fail('INVALID_REQUEST', 'build-receipt is missing'); receiptRec = { receipt: s }; } else if (Array.isArray(receiptRaw)) { if (receiptRaw.length === 0) throw fail('INVALID_REQUEST', 'build-receipt is missing'); receiptRec = { entries: receiptRaw }; } else { const rr = rec(receiptRaw); if (!rr) throw fail('INVALID_REQUEST', 'build-receipt must be an object'); if (Object.keys(rr).length === 0) throw fail('INVALID_REQUEST', 'build-receipt is missing'); receiptRec = { ...rr }; }
const budget = numFrom(tfr, ['budgetUsd', 'budget_usd', 'budget']) ?? numFrom(receiptRec, ['budgetUsd', 'budget_usd', 'budget']);
const spent = numFrom(tfr, ['spentUsd', 'costUsd', 'totalCostUsd', 'spent_usd', 'cost']) ?? numFrom(receiptRec, ['spentUsd', 'costUsd', 'totalCostUsd', 'spent_usd', 'cost']);
if (budget !== null && spent !== null && spent > budget) throw fail('CAP_EXCEEDED', 'budget cap exceeded');
const modes: string[] = [];
const modesRaw = tfr.modes;
if (Array.isArray(modesRaw)) { for (const m of modesRaw) { if (typeof m === 'string' && m.trim()) modes.push(m.trim()); } } else if (typeof modesRaw === 'string' && modesRaw.trim()) modes.push(modesRaw.trim());
if (modes.length === 0) modes.push('unit');
const target = txt(tfr.target) || txt(receiptRec.target) || itemId;
const files: string[] = [];
const filesRaw = receiptRec.files ?? receiptRec.artifacts ?? receiptRec.outputs;
if (Array.isArray(filesRaw)) { for (const f of filesRaw) { const fr = rec(f); const fv = typeof f === 'string' ? f.trim() : fr ? (txt(fr.path) || txt(fr.name) || txt(fr.id)) : ''; if (fv) files.push(fv); } }
const safeItem = itemId.replace(/\s+/g, '-');
const safeKind = kindStr.replace(/\s+/g, '-');
const basePath = 'build/' + safeKind + '/' + safeItem;
const outcomePath = basePath + '/build-outcome.json';
const sheetPath = basePath + '/build-sheet.json';
const buildJsonPath = basePath + '/build.json';
const branchRaw = txt(receiptRec.branch) || (itemRec ? txt(itemRec.branch) : '') || ('build/' + safeItem);
const branch = branchRaw.replace(/\s+/g, '-');
const remote = txt(receiptRec.remote);
const buildOutcome: Record<string, unknown> = { ok: true, passed: true, status: 'passed', item: itemId, itemId: itemId, kind: kindStr, target: target, modes: modes, path: outcomePath };
if (budget !== null) buildOutcome.budgetUsd = budget;
if (spent !== null) buildOutcome.spentUsd = spent;
const buildSheet: Record<string, unknown> = { ok: true, passed: true, status: 'passed', result: 'passed', item: itemId, itemId: itemId, kind: kindStr, target: target, modes: modes, files: files, summary: itemId + ' (' + kindStr + ') passed [' + modes.join(', ') + ']', path: sheetPath, steps: ['write-build-outcome', 'write-build-sheet', 'write-build-json', 'push-build-branch'] };
const draftReceipt: Record<string, unknown> = { ...receiptRec, ok: true, passed: true, status: 'passed', item: itemId, itemId: itemId, kind: kindStr, target: target, branch: branch, files: files, outcomePath: outcomePath, sheetPath: sheetPath, buildJsonPath: buildJsonPath };
let outcomeReply: Record<string, unknown> = {};
try { const r = await deps.fs('write-build-outcome', { path: outcomePath, content: JSON.stringify(buildOutcome, null, 2) }); outcomeReply = r && typeof r === 'object' ? r : {}; } catch (e) { throw wrap(e); }
if (outcomeReply.ok === false) throw fail('TEST_FACTORY_FAILED', 'write-build-outcome failed');
const outcomeReplyPath = txt(outcomeReply.path) || outcomePath;
let sheetReply: Record<string, unknown> = {};
try { const r = await deps.fs('write-build-sheet', { path: sheetPath, content: JSON.stringify(buildSheet, null, 2) }); sheetReply = r && typeof r === 'object' ? r : {}; } catch (e) { throw wrap(e); }
if (sheetReply.ok === false) throw fail('TEST_FACTORY_FAILED', 'write-build-sheet failed');
const sheetReplyPath = txt(sheetReply.path) || sheetPath;
let jsonReply: Record<string, unknown> = {};
try { const r = await deps.fs('write-build-json', { path: buildJsonPath, content: JSON.stringify(draftReceipt, null, 2) }); jsonReply = r && typeof r === 'object' ? r : {}; } catch (e) { throw wrap(e); }
if (jsonReply.ok === false) throw fail('TEST_FACTORY_FAILED', 'write-build-json failed');
const buildJsonReplyPath = txt(jsonReply.path) || buildJsonPath;
const pushRequest: Record<string, unknown> = { branch: branch };
if (remote) pushRequest.remote = remote;
let pushReply: Record<string, unknown> = {};
try { const r = await deps.git('push-build-branch', pushRequest); pushReply = r && typeof r === 'object' ? r : {}; } catch (e) { throw wrap(e); }
if (pushReply.ok === false) throw fail('TEST_FACTORY_FAILED', 'push-build-branch failed');
const finalBranch = txt(pushReply.branch) || branch;
const finalReceipt: Record<string, unknown> = { ...draftReceipt, branch: finalBranch, pushedBranch: finalBranch, outcomePath: outcomeReplyPath, sheetPath: sheetReplyPath, buildJsonPath: buildJsonReplyPath };
return { 'build-outcome': { ...buildOutcome, ok: true, passed: true, path: outcomeReplyPath }, 'build-sheet': { ...buildSheet, ok: true, passed: true, path: sheetReplyPath }, 'build-receipt': finalReceipt };
}
