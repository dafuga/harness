export async function executeProjectComputersAndWorkloads(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const fail = (code: string): never => { const err = new Error(code) as Error & { code: string }; err.code = code; throw err; };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const asRecord = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
if (!isRecord(input)) return fail('UNAUTHORIZED');
const reportRaw: unknown = input['computer-report'] ?? input['computerReport'] ?? input['computer_report'];
const timerRaw: unknown = input['timer-owner'] ?? input['timerOwner'] ?? input['timer_owner'];
if (!isRecord(reportRaw) || !isRecord(timerRaw)) return fail('UNAUTHORIZED');
const report = reportRaw;
const timerOwner = timerRaw;
if (report['revoked'] === true || report['keyRevoked'] === true || report['revokedKey'] === true || timerOwner['revoked'] === true) return fail('REVOKED_KEY');
if (report['signed'] === false) return fail('UNAUTHORIZED');
const signedBy = str(report['signedBy']);
const signerKey = str(report['signerKey']);
if (signedBy !== null && signerKey !== null && signedBy !== signerKey) return fail('UNAUTHORIZED');
const status = (str(report['status']) ?? str(timerOwner['reason']) ?? 'unknown').toLowerCase();
const mode = (str(report['mode']) ?? '').toLowerCase();
if (status === 'draining' || mode === 'draining') return fail('COMPUTER_DRAINING');
if (status === 'stopped' || status === 'offline' || status === 'dead' || status === 'terminated' || status === 'shutdown') return fail('COMPUTER_STOPPED');
const mismatch = (vals: Array<number | null>): boolean => { let found: number | null = null; for (const v of vals) { if (v !== null) { if (found !== null && found !== v) return true; found = v; } } return false; };
if (mismatch([num(report['revision']), num(report['currentRevision']), num(report['writeRevision'])])) return fail('REVISION_CONFLICT');
if (mismatch([num(timerOwner['revision']), num(timerOwner['currentRevision']), num(timerOwner['writeRevision'])])) return fail('REVISION_CONFLICT');
const reportRevision = num(report['revision']);
const timerRevision = num(timerOwner['revision']);
if (reportRevision !== null && timerRevision !== null && reportRevision !== timerRevision) return fail('REVISION_CONFLICT');
const computerId = str(report['computerId']) ?? str(timerOwner['computerId']) ?? str(timerOwner['ownerComputerId']);
const projectId = str(report['projectId']) ?? str(timerOwner['projectId']);
const hostId = str(report['hostId']) ?? str(timerOwner['hostId']);
if (computerId === null || projectId === null || hostId === null) return fail('UNAUTHORIZED');
const rp = str(report['projectId']);
const tp = str(timerOwner['projectId']);
if (rp !== null && tp !== null && rp !== tp) return fail('UNAUTHORIZED');
const rh = str(report['hostId']);
const th = str(timerOwner['hostId']);
if (rh !== null && th !== null && rh !== th) return fail('REVISION_CONFLICT');
const ownerComputerId = str(timerOwner['ownerComputerId']) ?? str(timerOwner['computerId']) ?? computerId;
const assignments: Array<Record<string, unknown>> = [];
const jobs: string[] = [];
for (const raw of asArray(timerOwner['assignments'])) { if (!isRecord(raw)) continue; const aOwner = str(raw['ownerComputerId']); const aComputer = str(raw['computerId']); if ((aOwner !== null && aOwner !== computerId) || (aComputer !== null && aComputer !== computerId)) continue; assignments.push({ timerId: str(raw['timerId']), jobId: str(raw['jobId']), computerId: aComputer ?? computerId, ownerComputerId: aOwner ?? computerId, hostId: str(raw['hostId']) ?? hostId, projectId: str(raw['projectId']) ?? projectId }); const jobId = str(raw['jobId']); if (jobId !== null && !jobs.includes(jobId)) jobs.push(jobId); }
const timers: Record<string, string> = {};
for (const source of [asRecord(timerOwner['timers']), asRecord(timerOwner['ownerByTimer'])]) { for (const key of Object.keys(source)) { if (source[key] === computerId) timers[key] = computerId; } }
for (const a of assignments) { const t = str(a['timerId']); if (t !== null) timers[t] = computerId; }
const agents = asArray(report['agents']);
const tests = asArray(report['tests']);
const parts = asArray(report['parts']);
const partsByTest = asRecord(report['partsByTest']);
const slotList = asArray(report['slots']);
const testSlotList = asArray(report['testSlots']);
const slots = slotList.length > 0 ? slotList : testSlotList;
const workloads: Record<string, unknown> = { timers, ownerByTimer: timers, assignments, jobs, agents, tests, parts, partsByTest, slots, testSlots: testSlotList.length > 0 ? testSlotList : slots };
const summary: Record<string, unknown> = { agentCount: agents.length, testCount: tests.length, partCount: parts.length, slotCount: slots.length, timerCount: Object.keys(timers).length, assignmentCount: assignments.length, jobCount: jobs.length, isOwner: ownerComputerId === computerId, takenOver: timerOwner['takenOver'] === true };
const revision = reportRevision ?? timerRevision;
const computer: Record<string, unknown> = { computerId, ownerComputerId, hostId, projectId, status, mode: str(report['mode']), revision, currentRevision: num(report['currentRevision']) ?? num(timerOwner['currentRevision']) ?? revision, writeRevision: num(report['writeRevision']) ?? num(timerOwner['writeRevision']) ?? revision, fenceRevision: num(timerOwner['fenceRevision']), previousComputerId: str(timerOwner['previousComputerId']), takenOver: timerOwner['takenOver'] === true, reason: str(timerOwner['reason']), keyId: str(report['keyId']), signedBy, signerKey, signed: report['signed'] === true, reportedAt: report['reportedAt'] ?? null, load: report['load'] ?? null, agents, testSlots: workloads['testSlots'], slots, tests, parts, partsByTest, timers, ownerByTimer: timers, assignments, jobs, workloads, summary };
return { 'computers-and-workloads': { computers: [computer], computer, projectId, hostId, computerId, ownerComputerId, revision, count: 1, summary } };
}