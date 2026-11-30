import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { HistoryStatusService } from '../../src/services/verification-evidence/history-status-service/HistoryStatusService';
import type { VerificationNote } from '../../src/core/git-source-history/historyTypes.types';
import type { VerificationRecord } from '../../src/core/verification-evidence/verificationTypes';
import type { recordLineage } from '../../src/utils/development-tooling/recordLineage';

type Fn = ReturnType<typeof vi.fn>;
type Status = 'passed' | 'failed';
type Source = Parameters<typeof recordLineage>[1];
const m = vi.hoisted(() => ({
	notesAll: vi.fn(async () => new Map()),
	gitAttempt: vi.fn(async () => 'tree-1'),
	noteId: vi.fn(() => [] as string[]),
	lineage: vi.fn(() => [] as string[]),
	deps: vi.fn(() => [] as string[]),
	wholeDeps: vi.fn(() => [] as string[]),
	ctorArgs: [] as unknown[][],
	instances: [] as Array<{ load: Fn; describe: Fn }>
}));

vi.mock(
	'../../src/repositories/git-source-history/history-note-repository/HistoryNoteRepository',
	() => ({
		HistoryNoteRepository: vi.fn(() => ({ all: m.notesAll }))
	})
);
vi.mock(
	'../../src/services/verification-evidence/history-status-service/attached-record-service/AttachedRecordService',
	() => ({
		AttachedRecordService: vi.fn((...args: unknown[]) => {
			m.ctorArgs.push(args);
			return m.instances[m.instances.push({ load: vi.fn(), describe: vi.fn() }) - 1];
		})
	})
);
vi.mock('../../src/adapters/git-source-history/GitAdapter', () => ({
	GitAdapter: vi.fn(() => ({ attempt: m.gitAttempt }))
}));
vi.mock('../../src/utils/verification-evidence/verificationNoteIdentity', () => ({
	verificationNoteIdentity: m.noteId
}));
vi.mock('../../src/utils/development-tooling/recordLineage', () => ({ recordLineage: m.lineage }));
vi.mock('../../src/utils/development-tooling/record-lineage/recordDependencies', () => ({
	recordDependencies: m.deps,
	wholeRecordDependencies: m.wholeDeps
}));

const CLIP = 'Clip parent metadata unavailable.';
const svc = () => new HistoryStatusService('/repo');
const note = (entries: unknown[], problems: string[] = []) => ({ entries, problems });
const c1Note = (entries: unknown[], problems: string[] = []) =>
	m.notesAll.mockResolvedValue(new Map([['c1', note(entries, problems)]]));
const baseLine = { kind: 'verification' as const, profile: 'p', finishedAt: 'f' };
const line = (record: string, status: Status = 'passed', commit = 'c1'): VerificationNote => ({
	...baseLine,
	record,
	status,
	source: { commit, tree: 't', base: 'b' },
	evidence: { commit: 'e1', path: `ev/${record}`, manifest: `m${record}` }
});
const sealed = (id: string, status: Status = 'passed') =>
	({ id, status }) as unknown as VerificationRecord;
const svcWithLoad = (record?: VerificationRecord, problems: string[] = []) => {
	const service = svc();
	m.instances[0].load.mockResolvedValue({ record, problems });
	return service;
};
const [unitId, symbol, evidence] = [
	'service.history-status',
	'HistoryStatusService',
	'examples-cases'
];
const rec = (state: string, output: unknown) => {
	const meta = { unitId, symbol, state, evidence, file: `${state}.json` };
	return recordExampleCases(meta, [{ name: state, input: 'c1', output }]);
};

beforeEach(() => {
	m.ctorArgs.length = m.instances.length = 0;
	m.notesAll.mockReset().mockResolvedValue(new Map());
	m.gitAttempt.mockReset().mockResolvedValue('tree-1');
	for (const fn of [m.noteId, m.lineage, m.deps, m.wholeDeps]) fn.mockReset().mockReturnValue([]);
});

test('pinned commits are passed to both record readers and the notes repository, and all() reads once', async () => {
	const pinned = { notes: 'n-commit', evidence: 'e-commit' };
	const s = new HistoryStatusService('/repo', pinned, { retainMedia: true });
	expect(m.ctorArgs[0]).toEqual(['/repo', 'e-commit', { retainMedia: true, notes: 'n-commit' }]);
	expect(m.ctorArgs[1]).toEqual(['/repo', 'e-commit', { retainMedia: false, notes: 'n-commit' }]);
	expect(s.attached).toBe(m.instances[0]);
	expect(s.pinned).toBe(pinned);
	const map = new Map([['c1', note([])]]);
	m.notesAll.mockResolvedValue(map);
	expect(await s.all()).toBe(map);
	expect(await s.all()).toBe(map);
	expect(m.notesAll.mock.calls).toEqual([['n-commit']]);
	await svc().all();
	expect(m.ctorArgs[2]).toEqual(['/repo', undefined, { notes: undefined }]);
	expect(m.notesAll).toHaveBeenLastCalledWith(undefined);
	await new HistoryStatusService('/repo', { notes: null, evidence: null }).all();
	expect(m.notesAll).toHaveBeenLastCalledWith(null);
	rec('constructor-pins-both-readers-and-all-reads-notes-once', { reads: 1 });
});
test('verifications flattens the verification lines of every commit and ignores other note kinds', async () => {
	const c1 = note([line('r1'), { kind: 'regression', commit: 'c1' }]);
	const c2 = note([line('r2', 'failed', 'c2')]);
	m.notesAll.mockResolvedValue(
		new Map([
			['c1', c1],
			['c2', c2]
		])
	);
	const out = await svc().verifications();
	expect(out).toEqual([line('r1'), line('r2', 'failed', 'c2')]);
	rec('verifications-returns-only-verification-lines', out);
});
test('a commit with no note has no records, is not verified and has no problems', async () => {
	const out = await svc().status('c1');
	expect(out).toEqual({ commit: 'c1', verified: false, records: [], problems: [] });
	expect(m.instances.map((r) => r.load.mock.calls.length)).toEqual([0, 0]);
	rec('status-of-unknown-commit-is-empty-and-unverified', out);
});
test('a passing record with no problems makes the commit verified', async () => {
	const [r1, record] = [line('r1', 'passed'), sealed('r1', 'passed')];
	const service = svc();
	c1Note([r1]);
	m.instances[0].load.mockResolvedValue({ record, problems: [], files: new Map() });
	const result = await service.status('c1');
	const records = [
		{ record: 'r1', status: 'passed', valid: true, problems: [], evidence: r1.evidence }
	];
	expect(result).toEqual({ commit: 'c1', verified: true, records, problems: [] });
	expect(m.gitAttempt).toHaveBeenCalledWith(['rev-parse', '--verify', 'c1^{tree}']);
	expect(m.noteId).toHaveBeenCalledWith(record, r1, 'tree-1');
	rec('status-verifies-a-passing-intact-record', result);
});
test('the sealed record decides the status, and several lines for the same record count once', async () => {
	const service = svc();
	c1Note([line('r1'), line('r1'), line('r2')]);
	m.instances[0].load.mockImplementation(async (ev: { path: string }) => ({
		record: ev.path === 'ev/r1' ? sealed('r1', 'failed') : sealed('other', 'passed'),
		problems: []
	}));
	const result = await service.status('c1');
	expect(result.records.map((r) => [r.record, r.status])).toEqual([
		['r1', 'failed'],
		['r2', 'passed']
	]);
	expect(result.verified).toBe(true);
	rec('status-takes-outcome-from-sealed-record-and-dedups-lines', result);
});
test('a record with problems is invalid and does not verify the commit; note problems are passed through', async () => {
	const service = svcWithLoad(sealed('r1'), ['file x is missing']);
	const noteErr = ['note line 2 is not a valid history entry'];
	const idErr = 'record tree does not match the commit tree';
	c1Note([line('r1')], noteErr);
	m.noteId.mockReturnValue([idErr]);
	const r = await service.status('c1');
	const rec0 = r.records[0];
	const summary = [r.verified, rec0.valid, rec0.problems, r.problems];
	expect(summary).toEqual([false, false, ['file x is missing', idErr], noteErr]);
	rec('status-with-problems-is-not-verified', r);
});
test('when the record cannot be loaded its load problems are the answer and no further check runs', async () => {
	const out = await svcWithLoad(undefined, ['evidence directory missing']).problems(line('r1'));
	expect(out).toEqual(['evidence directory missing']);
	expect([m.gitAttempt, m.noteId, m.lineage].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0]);
	rec('problems-without-a-loaded-record-returns-load-problems', out);
});
test('identity problems of the record itself are returned without judging its lineage', async () => {
	m.noteId.mockReturnValue(['record outcome differs from the note']);
	const out = await svcWithLoad(sealed('r1')).problems(line('r1'));
	expect(out).toEqual(['record outcome differs from the note']);
	expect(m.lineage).not.toHaveBeenCalled();
	rec('problems-stops-at-own-problems-before-lineage', out);
});
test('an intact record with no dependencies returns whatever the lineage check reports', async () => {
	const [record, u] = [sealed('r1'), sealed('unknown')];
	m.lineage.mockReturnValue(['inherited records form a cycle']);
	const out = await svcWithLoad(record).problems(line('r1'));
	expect(out).toEqual(['inherited records form a cycle']);
	expect(m.lineage).toHaveBeenCalledTimes(1);
	const [got, src] = m.lineage.mock.calls[0] as unknown as [VerificationRecord, Source];
	expect(got).toBe(record);
	const res = [src.find('unknown'), src.problems(u), src.clipProblems(u)];
	expect(res).toEqual([undefined, [], [CLIP]]);
	rec('problems-returns-lineage-of-intact-record', out);
});
test('records a record depends on are looked up by id, loaded and offered to the lineage check, with the whole ones read in full', async () => {
	const [root, dep, deep] = ['r1', 'd1', 'd2'].map((id) => sealed(id));
	const [d1, d2] = ['d1', 'd2'].map((id) => line(id, 'passed', 'c0'));
	const service = svcWithLoad(root);
	const depMap: Record<string, string[]> = { r1: ['d1', 'missing'], d1: ['d2'] };
	c1Note([line('r1'), d1, d2]);
	m.deps.mockImplementation((r: VerificationRecord) => depMap[r.id] ?? []);
	m.wholeDeps.mockImplementation((r: VerificationRecord) => (r.id === 'r1' ? ['d1'] : []));
	m.instances[0].describe
		.mockResolvedValueOnce({ record: dep, problems: ['clip warning'] })
		.mockResolvedValueOnce({ record: deep, problems: [] });
	m.instances[1].load.mockResolvedValue({ record: dep, problems: [] });
	m.lineage.mockImplementation((_r: VerificationRecord, s: Source) => [
		s.find('d1')?.id ?? '',
		s.find('missing')?.id ?? 'no-missing',
		s.problems(dep).join('|'),
		s.clipProblems(dep).join('|'),
		s.clipProblems({ id: 'missing' }).join('|')
	]);
	const out = await service.problems(line('r1'));
	expect(out).toEqual(['d1', 'no-missing', '', 'clip warning', CLIP]);
	expect(m.instances[1].load.mock.calls).toEqual([[d1.evidence]]);
	expect(m.instances[0].describe.mock.calls).toEqual([[d1.evidence], [d2.evidence]]);
	rec('problems-loads-dependencies-transitively', out);
});
