import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ConflictingTaskReviewVerdictError as ConflictErr } from '../../src/services/agents-providers/module-task-service/ConflictingTaskReviewVerdictError';
import { StaleTaskReviewError as StaleErr } from '../../src/services/agents-providers/module-task-service/StaleTaskReviewError';
import { TaskAcceptanceEvidenceError as EvErr } from '../../src/services/agents-providers/module-task-service/TaskAcceptanceEvidenceError';
import type * as EvMod from '../../src/services/agents-providers/module-task-service/acceptanceEvidence';
const M = vi.hoisted(() => {
	const [roots, fn] = [[] as string[], vi.fn];
	const [sync, cp, git] = [fn(async () => 0), fn(async () => 'c'.repeat(40)), fn()];
	const [all, integrity] = [fn(() => [] as unknown[]), fn(async () => [] as string[])];
	const [check, tw] = [fn(async () => ({ problems: [] as string[] })), fn(async () => ['a.ts'])];
	const EV = { commit: 'e'.repeat(40), record: 'rec-1', scope: 'full' as const, checks: 3 };
	const ev = fn(async () => EV);
	const mk = (o: object, t?: boolean) =>
		function (r: string) {
			if (t) roots.push(r);
			return { root: r, ...o };
		};
	const m = [
		{ acceptanceEvidence: ev },
		{ ModuleTaskAnalyticsService: mk({ sync }) },
		{ ModuleTaskWorktreeAdapter: mk({ checkpoint: cp }, true) },
		{ taskWrites: tw },
		{ GitAdapter: mk({ run: git }) },
		{ VerificationStoreRepository: mk({ all }) },
		{ VerificationCheckService: mk({ check, integrity }) }
	];
	return { roots, sync, cp, git, all, check, integrity, ev, tw, EV, m };
});
vi.mock('../../src/services/agents-providers/module-task-service/acceptanceEvidence', () => M.m[0]);
vi.mock('../../src/services/agents-providers/ModuleTaskAnalyticsService', () => M.m[1]);
vi.mock('../../src/adapters/agents-providers/ModuleTaskWorktreeAdapter', () => M.m[2]);
vi.mock('../../src/services/agents-providers/module-task-worker-service/taskClaim', () => M.m[3]);
vi.mock('../../src/adapters/git-source-history/GitAdapter', () => M.m[4]);
vi.mock('../../src/repositories/verification-evidence/VerificationStoreRepository', () => M.m[5]);
vi.mock('../../src/services/verification-evidence/VerificationCheckService', () => M.m[6]);
import * as rmt from '../../src/services/agents-providers/module-task-service/reviewModuleTask';
type Task = Awaited<ReturnType<typeof rmt.reviewModuleTask>>['task'];
const { reviewModuleTask: rev, TaskNotAwaitingAttemptReviewError: NotWait } = rmt;
const [S, K, C, D, F] = ['s', 'k', 'c', 'd', 'f'].map((x) => x.repeat(40));
const A = '11111111-1111-4111-8111-111111111111';
const m = { provider: 'claude', model: 'claude-haiku-4', intelligence: 'low', reportedModel: null };
const OW = { workspace: 'ws', pid: 1, startedAt: 'x' };
const CL = { worker: 'w1', token: A, startedAt: '2026-01-02T00:00:00.000Z', owner: OW };
const CB = { ...CL, token: '22222222-2222-4222-8222-222222222222' };
const R1 = { ...m, text: '', worktree: '/w', changedFiles: ['a.ts'], fallback: false };
const R2 = { finishedAt: '2026-01-02T00:10:00.000Z', attempt: A, checkpointCommit: K };
const RS = { ...R1, ...R2, sourceCommit: S, executions: [] };
const T1 = { id: 't1', status: 'review', contractHash: 'h1', sourceCommit: S };
const T2 = { module: { id: 'm1', goal: 'g', files: ['a.ts'] }, reviews: [], attempts: [] };
const revOf = (o: object) => ({ attempt: A, reviewer: 'daniel', feedback: '', ...m, ...o });
const tk = (o = {}) => ({ ...T1, ...T2, claimHistory: [], claim: CL, result: RS, ...o }) as Task;
const RV = [revOf({ verdict: 'accepted', at: '2026-01-02T02:00:00.000Z' })];
const n = (...a: Array<{ mock: { calls: unknown[] } }>) => a.map((f) => f.mock.calls.length);
const U = 'service.agents-providers-module-task-service-review-module-task';
const M0 = { unitId: U, symbol: 'reviewModuleTask', evidence: 'examples-cases' };
const rec = (s: string, input: unknown, output: unknown) =>
	recordExampleCases({ ...M0, state: s, file: `${s}.json` }, [{ name: s, input, output }]);
const mkRepo = (tasks: Task[], mut?: object) => {
	const read = vi.fn(async () => ({ commit: 'c1', data: { tasks } }));
	const update = vi.fn(async (fn: (x: { tasks: Task[] }) => unknown) => {
		const copy = JSON.parse(JSON.stringify({ tasks })) as { tasks: Task[] };
		if (mut) Object.assign(copy.tasks[0], mut);
		return { value: fn(copy), commit: 'c2' };
	});
	return { repo: { read, update } as unknown as Parameters<typeof rev>[1], read, update };
};
const run = (repo: Parameters<typeof rev>[1], inp: unknown) => rev('/repo', repo, 't1', inp);
const fail = (fn: () => Promise<unknown>) => fn().catch((e: Error) => e) as Promise<Error>;
const DF = 'a.ts\0b.ts\0';
const setGit = (diff = DF, mis = false, recs?: unknown[]) => {
	if (recs) M.all.mockReturnValue(recs);
	M.git.mockImplementation(async (a: string[]) => {
		if (a[0] === 'rev-parse') return D;
		if (a[0] === 'diff') return diff;
		const bad = a[3] === D ? 'sha-other' : 'sha-a';
		const ps = a.slice(a.indexOf('--') + 1);
		return ps.map((p) => `100644 blob ${mis && p === 'a.ts' ? bad : `sha-${p}`}\t${p}\0`).join('');
	});
};
const C1 = { id: 'c1', status: 'passed' };
const T0 = [C1, { id: 'c2', status: 'passed' }];
const R0 = { id: 'rec-1-long-id-123', source: { commit: D }, lite: false, status: 'passed' };
const R0B = { startedAt: '2026-01-02T00:00:00Z', failures: [], tests: T0 };
const mkRec = (o = {}) => ({ record: { ...R0, ...R0B, ...o } });
const EP = '../../src/services/agents-providers/module-task-service/acceptanceEvidence';
const realEv = (await vi.importActual<typeof EvMod>(EP)).acceptanceEvidence;
const INC = { attempt: A, verdict: 'incomplete', feedback: 'x' };
const chkErr = (e: Error, C0: new (...a: never[]) => Error, msg: string, nm = false) =>
	expect([e instanceof C0, e.message, nm ? e.name : C0.name]).toEqual([true, msg, C0.name]);
beforeEach(() => vi.clearAllMocks());
test('Verifies the evidence, records the accepted review and syncs analytics', async () => {
	const task = tk();
	const { repo, update } = mkRepo([task]);
	const inp = { attempt: A, verdict: 'accepted', evidence: 'HEAD', reviewer: 'daniel' };
	const { task: s, commit, replayed } = await run(repo, inp);
	const ok = [commit, replayed, s.status, 'cause' in s.reviews[0], ...n(M.cp, M.tw, M.sync)];
	expect(ok).toEqual(['c2', false, 'accepted', false, 0, 0, 1]);
	expect(M.ev.mock.calls).toEqual([['/repo', task, 'HEAD']]);
	expect(update.mock.calls).toEqual([[expect.any(Function), K]]);
	const at = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/);
	expect(s.reviews).toEqual([revOf({ verdict: 'accepted', evidence: M.EV, at })]);
	expect([s.result, s.claim]).toEqual([task.result, task.claim]);
	rec('accepted-review-needs-evidence-and-marks-task-accepted', inp, s.status);
});
test('Moves the submission to attempts, requeues the task and keeps the checkpoint as the repair commit', async () => {
	const task = tk();
	const b = { attempt: A, verdict: 'incomplete', cause: 'scope', feedback: 'Out of scope' };
	const { task: s, replayed } = await run(mkRepo([task]).repo, { ...b, reviewer: 'daniel' });
	expect([s.status, s.repairCommit, replayed]).toEqual(['queued', K, false]);
	expect([s.attempts, s.claimHistory]).toEqual([[task.result], [task.claim]]);
	expect(['result' in s, 'claim' in s, 'evidence' in s.reviews[0]]).toEqual([false, false, false]);
	expect(s.reviews).toEqual([revOf({ ...b, at: expect.any(String) })]);
	expect(n(M.ev, M.cp, M.sync)).toEqual([0, 0, 1]);
	rec('incomplete-review-requeues-and-keeps-the-work', b, s.repairCommit);
});
test('Creates a checkpoint from the worktree when the submission has none', async () => {
	const r0 = { ...RS, checkpointCommit: undefined };
	const tA = tk({ result: { ...r0, sourceCommit: F } });
	const { repo, update } = mkRepo([tA]);
	const inp = { ...INC, feedback: 'Fix it', reviewer: 'daniel' };
	expect([M.roots, (await run(repo, inp)).task.repairCommit]).toEqual([['/repo'], C]);
	expect(M.tw.mock.calls).toEqual([[expect.any(Object), { ...tA, sourceCommit: F }]]);
	expect(M.cp.mock.calls).toEqual([[{ cwd: '/w', source: F, paths: ['a.ts'] }]]);
	expect(update.mock.calls).toEqual([[expect.any(Function), C]]);
	await run(mkRepo([tk({ result: { ...r0, sourceCommit: undefined } })]).repo, inp);
	expect(M.cp).toHaveBeenLastCalledWith({ cwd: '/w', source: S, paths: ['a.ts'] });
	rec('incomplete-review-preserves-uncommitted-work-first', inp, C);
});
test('Returns the recorded review without writing when the same verdict is sent again', async () => {
	const task = tk({ status: 'accepted', result: undefined, claim: undefined, reviews: RV });
	const { repo, update } = mkRepo([task]);
	const inp = { attempt: A, verdict: 'accepted', evidence: 'HEAD' };
	expect(await run(repo, inp)).toEqual({ commit: 'c1', task, replayed: true });
	expect(n(update, M.ev, M.cp, M.sync)).toEqual([0, 0, 0, 0]);
	rec('resending-the-recorded-verdict-returns-it', inp, true);
});
test('Refuses a different verdict for an attempt that was already reviewed', async () => {
	const { repo, update } = mkRepo([tk({ status: 'accepted', reviews: RV })]);
	const msg = `Attempt ${A} was already reviewed as accepted; the incomplete verdict was refused.`;
	chkErr(await fail(() => run(repo, { ...INC, feedback: 'Changed my mind' })), ConflictErr, msg);
	expect(update).not.toHaveBeenCalled();
	rec('conflicting-verdict-for-a-reviewed-attempt-is-refused', INC, msg);
});
test('Refuses a review when the task, claim token, status or result does not match', async () => {
	const msg = 'Task is not awaiting this attempt review.';
	for (const o of [null, { status: 'queued' }, { claim: CB }, { result: undefined }]) {
		const { repo, update } = mkRepo(o ? [tk(o)] : []);
		chkErr(await fail(() => run(repo, INC)), NotWait, msg, true);
		expect(n(update, M.ev)).toEqual([0, 0]);
	}
	rec('review-needs-a-task-waiting-on-this-attempt', INC, msg);
});
test('Fails with StaleTaskReviewError when the queue changed between reading and saving', async () => {
	const msg = 'Task review is stale; no result was overwritten.';
	const muts = [{ contractHash: 'h2' }, { status: 'queued' }, { claim: CB }, { result: undefined }];
	for (const mut of muts) {
		chkErr(await fail(() => run(mkRepo([tk()], mut).repo, INC)), StaleErr, msg, true);
		expect(M.sync).not.toHaveBeenCalled();
	}
	rec('stale-review-does-not-overwrite', INC, msg);
});
test('Validates the review input with the schema before touching the queue', async () => {
	const m1 = 'Accepted review requires --evidence: a verified commit that carries the submission.';
	const m3 = 'Only incomplete reviews can specify a rejection cause.';
	const { repo, read } = mkRepo([tk()]);
	const v = async (inp: unknown, msg = '') =>
		expect((await fail(() => run(repo, inp))).message).toContain(msg);
	await v({ attempt: A, verdict: 'accepted' }, m1);
	await v({ attempt: A, verdict: 'incomplete' }, 'Incomplete review requires feedback.');
	await v({ ...INC, verdict: 'accepted', evidence: 'HEAD', cause: 'scope' }, m3);
	await v({ ...INC, attempt: 'not-a-uuid' });
	await v({ ...INC, extra: 1 });
	expect(read).not.toHaveBeenCalled();
	rec('invalid-review-input-is-rejected-before-reading', { attempt: A, verdict: 'accepted' }, m1);
});
test('Rejects acceptanceEvidence when the checkpoint is missing or the revision is not a commit', async () => {
	const m1 = 'The submission has no checkpoint commit to verify.';
	chkErr(await fail(() => realEv('/repo', tk({ result: {} }), 'HEAD')), EvErr, m1);
	expect(M.git).not.toHaveBeenCalled();
	M.git.mockRejectedValueOnce(new Error('bad rev'));
	const e2 = await fail(() => realEv('/repo', tk(), 'nope'));
	chkErr(e2, EvErr, 'Evidence revision nope is not a commit in this repository.');
	const revArgs = ['rev-parse', '--verify', '--end-of-options', 'nope^{commit}'];
	expect(M.git.mock.calls[0]?.[0]).toEqual(revArgs);
	rec('evidence-refuses-a-submission-without-checkpoint-or-revision', 'nope', e2.message);
});
test('Accepts a commit that carries the submitted files and has an intact full record; otherwise explains why not', async () => {
	const call = () => realEv('/repo', tk(), 'HEAD');
	const chk = async (msg: string, r?: unknown[] | 0, diff?: string, mis?: boolean) => {
		if (diff !== undefined) setGit(diff, mis);
		if (r) M.all.mockReturnValue(r);
		expect((await fail(call)).message).toBe(msg);
	};
	const fullRec = mkRec();
	const noRec = `No verification record exists for ${D}; run harness verify run --commit ${D} first.`;
	const pfx = `No verification record of ${D} proves m1: rec-1-long-i:`;
	const sc = (x: string) =>
		mkRec({ status: 'failed', failures: [`Scoped to ${x}: other modules skipped`], tests: [C1] });
	setGit(DF, false, [fullRec]);
	const full = await call();
	expect(full).toEqual({ commit: D, record: R0.id, scope: 'full', checks: 2 });
	expect(M.check.mock.calls).toEqual([[D, fullRec]]);
	expect(M.git.mock.calls[1]?.[0]).toEqual(['diff', '--name-only', '-z', S, K]);
	await chk(`Evidence commit ${D} does not carry the submitted a.ts unchanged.`, 0, DF, true);
	await chk('The submission changes no file; nothing can be accepted.', 0, '');
	await chk(noRec, [], DF);
	await chk(noRec, [mkRec({ source: { commit: '0'.repeat(40) } }), mkRec({ lite: true })]);
	M.check.mockClear();
	M.all.mockReturnValue([sc('m1')]);
	expect(await call()).toEqual({ commit: D, record: R0.id, scope: 'entity', checks: 1 });
	expect(n(M.integrity, M.check)).toEqual([1, 0]);
	await chk(`${pfx} the record is not scoped to m1`, [sc('m2')]);
	M.check.mockResolvedValueOnce({ problems: ['lineage broken'] });
	await chk(`${pfx} lineage broken`, [fullRec]);
	rec('evidence-checks-the-submitted-files-and-the-record', 'HEAD', full);
});
