export async function executeGeneratePart(input: Record<string, unknown>, deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const declared = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
const fail = (code: string, message: string): never => { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; };
if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_REQUEST', 'input must be an object');
const waveContractsRaw = input['wave-contracts'] !== undefined ? input['wave-contracts'] : (input['waveContracts'] !== undefined ? input['waveContracts'] : input['waves']);
const item = input['item'];
const coderRaw = input['coder'];
if (item === undefined || item === null || item === '') fail('INVALID_REQUEST', 'item is required');
if (coderRaw === undefined || coderRaw === null || coderRaw === '') fail('INVALID_REQUEST', 'coder is required');
let wavesRaw: unknown = waveContractsRaw;
if (wavesRaw && typeof wavesRaw === 'object' && !Array.isArray(wavesRaw)) { const wo = wavesRaw as Record<string, unknown>; if (Array.isArray(wo['waves'])) wavesRaw = wo['waves']; if (Array.isArray(wo['wave-contracts'])) wavesRaw = wo['wave-contracts']; }
if (!Array.isArray(wavesRaw) || wavesRaw.length === 0) fail('INVALID_REQUEST', 'wave-contracts must be a non-empty array');
const entries: Array<{ part: string; contractId: string; waveId: string; waveIndex: number }> = [];
const seen = new Set<string>();
const addEntry = (part: string, contractId: string, waveId: string, waveIndex: number) => { const key = contractId + '|' + part; if (seen.has(key)) return; seen.add(key); entries.push({ part: part, contractId: contractId, waveId: waveId, waveIndex: waveIndex }); };
for (const wave of wavesRaw as unknown[]) {
if (typeof wave === 'string') { addEntry(wave, wave, '', 0); continue; }
if (!wave || typeof wave !== 'object' || Array.isArray(wave)) continue;
const w = wave as Record<string, unknown>;
const waveId = typeof w['waveId'] === 'string' ? (w['waveId'] as string) : (typeof w['id'] === 'string' ? (w['id'] as string) : '');
const waveIndex = typeof w['waveIndex'] === 'number' ? (w['waveIndex'] as number) : 0;
if (Array.isArray(w['parts'])) for (const p of w['parts'] as unknown[]) if (typeof p === 'string' && p) addEntry(p, waveId ? waveId + ':' + p : p, waveId, waveIndex);
if (Array.isArray(w['contracts'])) for (const c of w['contracts'] as unknown[]) { if (!c || typeof c !== 'object') continue; const co = c as Record<string, unknown>; const ps = typeof co['part'] === 'string' ? (co['part'] as string) : (typeof co['id'] === 'string' ? (co['id'] as string) : ''); if (!ps) continue; const cid = typeof co['contractId'] === 'string' ? (co['contractId'] as string) : (waveId ? waveId + ':' + ps : ps); const wid = typeof co['waveId'] === 'string' ? (co['waveId'] as string) : waveId; const wi = typeof co['waveIndex'] === 'number' ? (co['waveIndex'] as number) : waveIndex; addEntry(ps, cid, wid, wi); }
if (typeof w['part'] === 'string') { const ps2 = w['part'] as string; addEntry(ps2, typeof w['contractId'] === 'string' ? (w['contractId'] as string) : (waveId ? waveId + ':' + ps2 : ps2), waveId, waveIndex); }
}
const candidates: string[] = [];
const collect = (value: unknown, depth: number): void => {
if (depth < 0) return;
if (typeof value === 'string') { const t = value.trim(); if (t) candidates.push(t); return; }
if (Array.isArray(value)) { for (const v of value) collect(v, depth - 1); return; }
if (value && typeof value === 'object') for (const k of Object.keys(value as Record<string, unknown>)) collect((value as Record<string, unknown>)[k], depth - 1);
};
// The queue supplies its selected contract. Older step callers can still select
// a part directly through item when their wave has no selection.
const firstWave = (wavesRaw as unknown[])[0];
const queuedSelection = firstWave && typeof firstWave === 'object'
  ? (firstWave as Record<string, unknown>)['selectedContractId']
  : undefined;
collect(typeof item === 'string' ? queuedSelection ?? item : item, 5);
let matched: { part: string; contractId: string; waveId: string; waveIndex: number } | undefined = undefined;
for (const cand of candidates) { const found = entries.find((e) => e.part === cand || e.contractId === cand); if (found) { matched = found; break; } }
if (!matched) for (const cand of candidates) { const found = entries.find((e) => cand.length >= 3 && (e.part.endsWith(cand) || cand.endsWith(e.part) || e.contractId.endsWith(cand) || cand.endsWith(e.contractId))); if (found) { matched = found; break; } }
if (!matched) fail('ITEM_NOT_FOUND', 'item not found in wave contracts');
const entry = matched as { part: string; contractId: string; waveId: string; waveIndex: number };
const prompt = 'Generate and wire one module or part from its wave contract. Return generated-part with part, contractId, waveId, path and complete content for part ' + entry.part + ' contract ' + entry.contractId + ' wave ' + entry.waveId + '. Use the coder and wave contract facts provided.';
const replyUnknown: unknown = await deps.model({ prompt: prompt, facts: { 'wave-contracts': waveContractsRaw, item, 'selected-contract': entry, coder: coderRaw } });
if (!replyUnknown || typeof replyUnknown !== 'object' || Array.isArray(replyUnknown)) fail('INVALID_REQUEST', 'model reply must be an object');
const reply = replyUnknown as Record<string, unknown>;
const refusalReason = typeof reply['reason'] === 'string' ? (reply['reason'] as string) : (typeof reply['error'] === 'string' ? (reply['error'] as string) : 'model refused to generate the part');
if (reply['refused'] === true || reply['refusal'] || reply['status'] === 'refused' || reply['status'] === 'denied' || reply['action'] === 'refused' || (typeof reply['error'] === 'string' && (reply['error'] as string).length > 0)) fail('INVALID_REQUEST', 'model refused to generate part: ' + refusalReason);
let generatedPart: unknown = reply['generated-part'];
if (generatedPart === undefined) generatedPart = reply['generatedPart'] !== undefined ? reply['generatedPart'] : (reply['generated_part'] !== undefined ? reply['generated_part'] : (reply['result'] !== undefined ? reply['result'] : reply['output']));
if (generatedPart === undefined && (typeof reply['content'] === 'string' || typeof reply['code'] === 'string' || typeof reply['source'] === 'string' || typeof reply['path'] === 'string')) generatedPart = { part: entry.part, contractId: entry.contractId, waveId: entry.waveId, waveIndex: entry.waveIndex, path: typeof reply['path'] === 'string' ? reply['path'] : 'parts/' + entry.part + '.ts', content: typeof reply['content'] === 'string' ? reply['content'] : (typeof reply['code'] === 'string' ? reply['code'] : reply['source']), status: 'generated' };
if (generatedPart === undefined || generatedPart === null || generatedPart === '') fail('INVALID_REQUEST', 'model reply missing generated-part');
let content: string | undefined = undefined;
let filePath: string | undefined = undefined;
if (typeof generatedPart === 'string') { const t = (generatedPart as string).trim().toLowerCase(); if (t.startsWith('refused') || t.startsWith('i cannot') || t.startsWith('cannot generate') || t.startsWith('unable to generate')) fail('INVALID_REQUEST', 'model refused to generate part'); content = generatedPart as string; }
else if (generatedPart && typeof generatedPart === 'object' && !Array.isArray(generatedPart)) { const g = generatedPart as Record<string, unknown>; if (g['refused'] === true || g['status'] === 'refused' || g['status'] === 'denied') fail('INVALID_REQUEST', 'model refused to generate part'); const c = g['content'] !== undefined ? g['content'] : (g['code'] !== undefined ? g['code'] : (g['source'] !== undefined ? g['source'] : (g['text'] !== undefined ? g['text'] : g['implementation']))); if (typeof c === 'string') content = c; const p = g['path'] !== undefined ? g['path'] : (g['filePath'] !== undefined ? g['filePath'] : (g['file'] !== undefined ? g['file'] : g['filename'])); if (typeof p === 'string' && p) filePath = p; }
if (!filePath) filePath = 'parts/' + entry.part + '.ts';
if (content && content.trim().length > 0 && typeof deps.fs === 'function') {
let writeReply: Record<string, unknown> = {};
try { writeReply = await deps.fs('write-part', { path: filePath, content: content }); } catch (err) { const errCode = err && typeof err === 'object' && typeof (err as Record<string, unknown>)['code'] === 'string' ? ((err as Record<string, unknown>)['code'] as string) : ''; if (errCode && declared.indexOf(errCode) >= 0) throw err; fail('TEST_FACTORY_FAILED', 'write-part failed: ' + (err instanceof Error ? err.message : String(err))); }
if (writeReply && typeof writeReply === 'object' && writeReply['ok'] === false) fail('TEST_FACTORY_FAILED', 'write-part failed');
}
return { 'generated-part': generatedPart };
}