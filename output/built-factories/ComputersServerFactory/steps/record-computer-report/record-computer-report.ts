type Rec = Record<string, unknown>;
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function pick(obj: Rec, keys: string[]): unknown { for (const k of keys) { const v = obj[k]; if (v !== undefined && v !== null) return v; } return undefined; }
function str(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined; }
function num(v: unknown): number | undefined { if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); return Number.isFinite(n) ? n : undefined; } return undefined; }
function norm(v: unknown): string { return typeof v === 'string' ? v.trim().toLowerCase() : ''; }
function arr(v: unknown): unknown[] { return Array.isArray(v) ? v : []; }
function collectStr(v: unknown, out: Set<string>): void { if (typeof v === 'string') { const s = str(v); if (s) { out.add(s); out.add(s.toLowerCase()); } } for (const item of arr(v)) { const s = str(item); if (s) { out.add(s); out.add(s.toLowerCase()); } } }
export async function executeRecordComputerReport(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRec(input)) fail('UNAUTHORIZED', 'Missing validated-request.');
const validatedRaw = pick(input, ['validated-request', 'validatedRequest', 'validated_request']);
if (!isRec(validatedRaw)) fail('UNAUTHORIZED', 'Missing validated-request.');
const validated: Rec = validatedRaw;
let signedRaw = pick(validated, ['signed-computer-report', 'signedComputerReport', 'signed_computer_report', 'computer-report', 'report']);
if (!isRec(signedRaw)) { if (str(pick(validated, ['computerId', 'computer-id'])) && str(pick(validated, ['signature', 'sig']))) { signedRaw = validated; } else { fail('UNAUTHORIZED', 'Missing signed computer report.'); } }
const signed: Rec = isRec(signedRaw) ? signedRaw : validated;
const modeRaw = pick(validated, ['computer-mode', 'computerMode', 'computer_mode', 'mode-info', 'modeInfo']);
const mode: Rec = isRec(modeRaw) ? modeRaw : {};
const projectId = str(pick(signed, ['projectId', 'project-id', 'project_id']));
const hostId = str(pick(signed, ['hostId', 'host-id', 'host_id', 'host']));
const computerId = str(pick(signed, ['computerId', 'computer-id', 'computer_id', 'computer']));
const keyCandidates: string[] = [];
for (const k of ['keyId', 'key-id', 'key_id', 'signerKey', 'signer-key', 'signer_key', 'signedBy', 'signed-by', 'signed_by', 'signer']) { const s = str(pick(signed, [k])); if (s && !keyCandidates.includes(s)) keyCandidates.push(s); }
const keyId = str(pick(signed, ['keyId', 'key-id', 'key_id'])) ?? keyCandidates[0];
const signedBy = str(pick(signed, ['signedBy', 'signed-by', 'signed_by'])) ?? keyCandidates[0];
const signerKey = str(pick(signed, ['signerKey', 'signer-key', 'signer_key', 'signer'])) ?? keyCandidates[0];
const revoked = new Set<string>();
collectStr(pick(mode, ['revoked_keys', 'revokedKeys', 'revoked-keys', 'revoked_key', 'blacklistedKeys', 'blacklisted_keys']), revoked);
collectStr(pick(validated, ['revoked_keys', 'revokedKeys', 'revoked-keys', 'blacklistedKeys', 'blacklisted_keys']), revoked);
collectStr(pick(signed, ['revoked_keys', 'revokedKeys', 'revoked-keys']), revoked);
for (const c of keyCandidates) { if (revoked.has(c) || revoked.has(c.toLowerCase())) fail('REVOKED_KEY', 'Signer key is revoked.'); }
const modeName = norm(pick(mode, ['mode']));
const modeStatus = norm(pick(mode, ['status', 'state']));
const signedStatus = norm(pick(signed, ['status', 'state']));
if (modeName === 'revoked' || modeStatus === 'revoked' || signedStatus === 'revoked' || pick(mode, ['revoked']) === true || pick(validated, ['revoked']) === true) fail('REVOKED_KEY', 'Computer key is revoked.');
if (pick(signed, ['signed', 'isSigned', 'verified']) === false) fail('UNAUTHORIZED', 'Computer report is not signed.');
const signature = str(pick(signed, ['signature', 'sig']));
if (!signature) fail('UNAUTHORIZED', 'Computer report signature is missing.');
if (keyCandidates.length === 0) fail('UNAUTHORIZED', 'Computer report signer is missing.');
if (!projectId || !hostId || !computerId) fail('UNAUTHORIZED', 'Computer report identity is incomplete.');
const modeProject = str(pick(mode, ['projectId', 'project-id', 'project_id']));
if (modeProject && projectId && modeProject !== projectId) fail('UNAUTHORIZED', 'Computer report project does not match computer mode.');
const modeHost = str(pick(mode, ['hostId', 'host-id', 'host_id', 'host']));
if (modeHost && hostId && modeHost !== hostId) fail('UNAUTHORIZED', 'Computer report host does not match computer mode.');
const modeComputer = str(pick(mode, ['computerId', 'computer-id', 'computer_id', 'computer']));
if (modeComputer && computerId && modeComputer !== computerId) fail('UNAUTHORIZED', 'Computer report computer does not match computer mode.');
const draining = new Set(['draining', 'drain', 'maintenance', 'quiescing', 'decommissioning']);
const stopped = new Set(['stopped', 'stop', 'offline', 'shutdown', 'paused', 'suspended', 'inactive', 'disabled', 'terminated', 'dead']);
const statusValues: string[] = [signedStatus, modeName, modeStatus, norm(pick(signed, ['computerStatus', 'computer-status']))];
if (statusValues.some((s) => draining.has(s))) fail('COMPUTER_DRAINING', 'Computer is draining.');
if (statusValues.some((s) => stopped.has(s))) fail('COMPUTER_STOPPED', 'Computer is stopped.');
const reportRevision = num(pick(signed, ['revision', 'reportRevision', 'report-revision', 'report_revision']));
let currentRevision = num(pick(mode, ['currentRevision', 'current-revision', 'current_revision', 'serverRevision', 'storedRevision']));
if (currentRevision === undefined) currentRevision = num(pick(signed, ['currentRevision', 'current-revision', 'current_revision', 'serverRevision', 'storedRevision']));
if (currentRevision === undefined) currentRevision = num(pick(mode, ['revision']));
let writeRevision = num(pick(mode, ['writeRevision', 'write-revision', 'write_revision', 'nextRevision', 'expectedRevision']));
if (writeRevision === undefined) writeRevision = num(pick(signed, ['writeRevision', 'write-revision', 'write_revision', 'nextRevision', 'expectedRevision']));
if (reportRevision === undefined) fail('REVISION_CONFLICT', 'Computer report revision is missing.');
const rev: number = reportRevision as number;
if (currentRevision !== undefined && writeRevision !== undefined) { if (rev !== currentRevision && rev !== writeRevision) fail('REVISION_CONFLICT', 'Computer report revision does not match the current revision.'); } else if (currentRevision !== undefined) { if (rev !== currentRevision) fail('REVISION_CONFLICT', 'Computer report revision does not match the current revision.'); } else if (writeRevision !== undefined) { if (rev !== writeRevision) fail('REVISION_CONFLICT', 'Computer report revision does not match the expected write revision.'); }
const agents = arr(pick(signed, ['agents', 'agentList', 'agent-list', 'agent_list']));
const slotsList = arr(pick(signed, ['testSlots', 'test-slots', 'test_slots', 'slots', 'tests', 'testCases']));
const partsByTest: Rec = {};
const flatParts: unknown[] = [];
const testSlots: unknown[] = slotsList.map((slotUnknown, idx) => { if (!isRec(slotUnknown)) return slotUnknown; const slot: Rec = slotUnknown; const slotParts = arr(pick(slot, ['parts', 'ownedParts', 'partsOwned', 'partIds', 'part-ids'])); const testKey = str(pick(slot, ['testId', 'test-id', 'test_id', 'id', 'name', 'slotId', 'slot-id', 'slot_id'])) ?? ('slot-' + String(idx)); partsByTest[testKey] = slotParts; for (const p of slotParts) flatParts.push(p); return { ...slot, slotId: str(pick(slot, ['slotId', 'slot-id', 'slot_id'])) ?? testKey, testId: str(pick(slot, ['testId', 'test-id', 'test_id', 'id'])) ?? testKey, status: str(pick(slot, ['status', 'state'])) ?? 'unknown', parts: slotParts }; });
const topParts = arr(pick(signed, ['parts', 'partOwnership', 'partsOwned', 'ownedParts']));
const parts: unknown[] = topParts.length > 0 ? topParts : flatParts;
let load: unknown = pick(signed, ['load', 'systemLoad', 'system-load', 'metrics', 'resources']);
if (load === undefined) { const loadObj: Rec = {}; const cpu = num(pick(signed, ['cpuPercent', 'cpuLoad', 'cpu'])); const mem = num(pick(signed, ['memoryPercent', 'memoryLoad', 'memory'])); const disk = num(pick(signed, ['diskPercent', 'diskLoad', 'disk'])); if (cpu !== undefined) loadObj['cpuPercent'] = cpu; if (mem !== undefined) loadObj['memoryPercent'] = mem; if (disk !== undefined) loadObj['diskPercent'] = disk; load = cpu !== undefined || mem !== undefined || disk !== undefined ? loadObj : null; }
const testsRaw = arr(pick(signed, ['tests', 'testCases', 'test-cases']));
const testsValue: unknown[] = testsRaw.length > 0 ? testsRaw : testSlots;
const reportedAt = pick(signed, ['reportedAt', 'reported-at', 'timestamp', 'time', 'createdAt']) ?? null;
const statusValue = str(pick(signed, ['status', 'state'])) ?? str(pick(mode, ['status', 'state', 'mode'])) ?? 'unknown';
const currentOut = currentRevision !== undefined ? currentRevision : rev;
const writeOut = writeRevision !== undefined ? writeRevision : rev;
const idempotent = currentRevision !== undefined && rev === currentRevision;
const computerReport: Rec = { ...signed, projectId, hostId, computerId, status: statusValue, mode: str(pick(mode, ['mode'])) ?? null, revision: rev, currentRevision: currentOut, writeRevision: writeOut, storedRevision: rev, keyId, signedBy, signerKey, signature, signed: true, load, agents, testSlots, slots: testSlots, tests: testsValue, parts, partsByTest, reportedAt };
const acceptedOrRefused: Rec = { accepted: true, refused: false, decision: 'accepted', outcome: 'accepted', status: 'accepted', projectId, hostId, computerId, revision: rev, currentRevision: currentOut, writeRevision: writeOut, storedRevision: rev, idempotent, idempotentRetry: idempotent };
return { 'computer-report': computerReport, 'accepted-or-refused': acceptedOrRefused };
}