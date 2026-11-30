import { beforeEach, test, vi } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { notesRef, type HistoryNote } from '../../src/core/git-source-history/historyTypes';
import { canonicalJson } from '../../src/utils/development-tooling/canonicalJson';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const m = vi.hoisted(() => ({
	roots: [] as string[],
	exec: vi.fn(),
	run: vi.fn(),
	attempt: vi.fn(),
	bytes: vi.fn(),
	delay: vi.fn(async () => {})
}));
vi.mock('../../src/adapters/git-source-history/GitAdapter', () => ({
	GitAdapter: class {
		constructor(root: string) {
			m.roots.push(root);
			Object.assign(this, { exec: m.exec, run: m.run, attempt: m.attempt, bytes: m.bytes });
		}
	}
}));
vi.mock('node:timers/promises', () => ({ setTimeout: m.delay }));

import { HistoryNoteRepository } from '../../src/repositories/git-source-history/history-note-repository/HistoryNoteRepository';

const [a, b, f] = ['a', 'b', 'f'].map((c) => c.repeat(40));
const ok = (text = '') => ({ code: 0, stdout: Buffer.from(text), stderr: '' });
const nope = (stderr = '') => ({ code: 1, stdout: Buffer.from(''), stderr });
const env = (n = 'Harness', e = 'harness@localhost') => ({
	GIT_AUTHOR_NAME: n,
	GIT_AUTHOR_EMAIL: e,
	GIT_COMMITTER_NAME: n,
	GIT_COMMITTER_EMAIL: e
});
const line = (record: string, commit = a): string =>
	JSON.stringify({
		schemaVersion: 1,
		kind: 'verification',
		record,
		status: 'passed',
		profile: 'p1',
		finishedAt: '2026-10-10T00:00:00.000Z',
		source: { commit, tree: 'c'.repeat(40), base: null },
		evidence: { commit: 'd'.repeat(40), path: `records/${record}`, manifest: 'e'.repeat(64) }
	});
const r1 = `${line('r1')}\n`;
const entry = JSON.parse(line('r1')) as HistoryNote;
const blobs = (texts: string[]): Buffer =>
	Buffer.concat(texts.map((t, i) => Buffer.from(`x${i + 1} blob ${Buffer.byteLength(t)}\n${t}\n`)));
const errOf = async (p: Promise<unknown>) => (await p.catch((x: unknown) => x)) as Error;
const meta = { unitId: 'repository.history-note', evidence: 'examples-cases' };
const rec = (state: string, method: string, output: unknown) =>
	recordExampleCases(
		{ ...meta, symbol: `HistoryNoteRepository.${method}`, state, file: `${state}.json` },
		[{ name: method, input: state, output }]
	);
type Wire = { shown?: ReturnType<typeof ok>; move?: () => ReturnType<typeof ok>; user?: string[] };
function wire(tip: string | undefined, next: string, o: Wire = {}) {
	m.attempt.mockImplementation(async (args: string[]) => {
		if (args[0] === 'config') return args[1] === 'user.name' ? o.user?.[0] : o.user?.[1];
		if (args[3] === `${notesRef}^{commit}`) return tip;
		return args[3]?.startsWith(`${notesRef}-pending/`) ? next : undefined;
	});
	m.exec.mockImplementation(async (args: string[]) => {
		if (args[0] === 'notes' && args[2] === 'show') return o.shown ?? nope();
		if (args[0] === 'update-ref' && args[1] === notesRef) return o.move ? o.move() : ok();
		return ok();
	});
	m.run.mockResolvedValue('');
}
let repo: HistoryNoteRepository;
beforeEach(() => {
	m.roots.length = 0;
	vi.resetAllMocks();
	m.delay.mockResolvedValue(undefined);
	repo = new HistoryNoteRepository('/work/repo');
	expect(m.roots).toEqual(['/work/repo']);
});
test('text returns the raw note of a commit, or an empty string when git has none', async () => {
	m.exec.mockResolvedValueOnce(ok(r1)).mockResolvedValueOnce(nope('no note'));
	expect(await repo.text(a)).toBe(r1);
	expect(m.exec.mock.calls).toEqual([[['notes', `--ref=${notesRef}`, 'show', a]]]);
	expect(await repo.text(a)).toBe('');
	rec('text-returns-note-or-empty-string', 'text', '');
});
test('read without a notes revision parses the current note and reports lines that are invalid or for another commit', async () => {
	m.exec
		.mockResolvedValueOnce(ok(`${r1}not json\n${line('r2', b)}\n`))
		.mockResolvedValueOnce(nope());
	const r = await repo.read(a);
	const p3 = `note line 3 was written for commit ${b}, not this commit`;
	expect(r).toMatchObject({
		entries: [{ kind: 'verification', record: 'r1' }],
		problems: ['note line 2 is not a valid history entry', p3]
	});
	expect(await repo.read(a)).toEqual({ entries: [], problems: [] });
	rec('read-current-notes-reports-foreign-and-broken-lines', 'read', r.problems);
});
test('read with a notes revision reads the blob that commit holds for the commit, null holds nothing and a short hash is refused', async () => {
	const tree = `100644 blob bb01\t${a.slice(0, 2)}/${a.slice(2)}\n100644 blob bb02\t${b}\nREADME-not-a-note`;
	m.run.mockResolvedValue(tree);
	m.bytes.mockResolvedValueOnce(blobs([r1]));
	const r = await repo.read(a, f);
	expect(r).toMatchObject({ entries: [{ record: 'r1' }], problems: [] });
	expect(m.run).toHaveBeenCalledWith(['ls-tree', '-r', `${f}^{commit}`]);
	expect(m.bytes).toHaveBeenCalledWith(['cat-file', '--batch'], { input: 'bb01\n' });
	expect(m.exec).not.toHaveBeenCalled();
	m.bytes.mockClear();
	const empty = { entries: [], problems: [] };
	expect([await repo.read('c'.repeat(40), f), m.bytes.mock.calls.length]).toEqual([empty, 0]);
	m.run.mockClear();
	expect([await repo.read(a, null), m.run.mock.calls.length]).toEqual([empty, 0]);
	const err = await errOf(repo.read(a, 'abc'));
	const msg = 'A notes revision must be a full commit hash.';
	expect([err instanceof ExpectedCliError, err.message]).toEqual([true, msg]);
	rec('read-at-a-notes-commit-uses-its-tree', 'read', r.entries.length);
});
test('append writes the merged note on a private pending ref and moves the notes ref only if it is unchanged, returning true', async () => {
	wire('tip1', 'tip2');
	expect(await repo.append(a, [entry])).toBe(true);
	const p = (m.run.mock.calls[0][0] as string[])[1];
	expect(p).toMatch(/^refs\/notes\/harness-pending\/\d+-[0-9a-f-]{36}$/);
	expect(m.run).toHaveBeenNthCalledWith(1, ['update-ref', p, 'tip1']);
	const opt = { input: `${canonicalJson(entry)}\n`, env: env() };
	expect(m.run).toHaveBeenNthCalledWith(2, ['notes', `--ref=${p}`, 'add', '-f', '-F', '-', a], opt);
	expect(m.exec).toHaveBeenCalledWith(['update-ref', notesRef, 'tip2', 'tip1']);
	expect(m.exec).toHaveBeenLastCalledWith(['update-ref', '-d', p]);
	rec('append-adds-new-lines-on-a-private-ref-and-moves-the-notes', 'append', true);
});
test('append starts the notes ref from the all-zero id when there are no notes yet', async () => {
	wire(undefined, 'tip2');
	expect(await repo.append(a, [entry])).toBe(true);
	expect(m.run.mock.calls.some(([args]) => (args as string[])[0] === 'update-ref')).toBe(false);
	expect(m.exec).toHaveBeenCalledWith(['update-ref', notesRef, 'tip2', '0'.repeat(40)]);
	rec('append-creates-the-notes-ref-when-none-exists', 'append', true);
});
test('append returns false and writes nothing when every line is already in the note', async () => {
	wire('tip1', 'tip1', { shown: ok(`${canonicalJson(entry)}\n`) });
	expect(await repo.append(a, [entry])).toBe(false);
	const p = (m.run.mock.calls[0][0] as string[])[1];
	expect(m.run.mock.calls.some(([args]) => (args as string[]).includes('add'))).toBe(false);
	expect(m.exec.mock.calls.some(([x]) => x[0] === 'update-ref' && x[1] === notesRef)).toBe(false);
	expect(m.exec).toHaveBeenCalledWith(['update-ref', '-d', p]);
	rec('append-with-nothing-new-returns-false', 'append', false);
});
test('append retries when the notes ref moved, and fails with an expected error after 20 attempts', async () => {
	let n = 0;
	wire('tip1', 'tip2', { move: () => (++n === 1 ? nope('stale') : ok()) });
	expect(await repo.append(a, [entry])).toBe(true);
	expect(m.delay).toHaveBeenCalledTimes(1);
	const del = m.exec.mock.calls.filter(([x]) => x[0] === 'update-ref' && x[1] === '-d');
	expect([del.length, del[0][0][2] !== del[1][0][2]]).toEqual([2, true]);
	m.run.mockClear();
	m.delay.mockClear();
	wire('tip1', 'tip2', { move: () => nope('stale') });
	const err = await errOf(repo.append(a, [entry]));
	const msg = 'The Harness notes kept changing while a line was being added; try again.';
	expect([err instanceof ExpectedCliError, err.message]).toEqual([true, msg]);
	const adds = m.run.mock.calls.filter(([x]) => (x as string[]).includes('add')).length;
	expect([adds, m.delay.mock.calls.length]).toEqual([20, 20]);
	rec('append-retries-when-the-notes-moved-and-gives-up-after-20-attempts', 'append', 20);
});
test('merge runs git notes merge with cat_sort_uniq on the private ref and reports whether the notes moved', async () => {
	const rem = 'refs/harness/remotes/origin/notes';
	wire('tip1', 'tip2');
	expect(await repo.merge(rem)).toBe(true);
	const p = (m.run.mock.calls[0][0] as string[])[1];
	const args = ['notes', `--ref=${p}`, 'merge', '--quiet', '-s', 'cat_sort_uniq', rem];
	expect(m.run).toHaveBeenCalledWith(args, { env: env() });
	m.exec.mockClear();
	wire('tip1', 'tip1');
	expect(await repo.merge(rem)).toBe(false);
	expect(m.exec.mock.calls.some(([x]) => x[0] === 'update-ref' && x[1] === notesRef)).toBe(false);
	m.run.mockClear();
	wire('tip1', 'tip2', { user: ['Ana', 'ana@example.com'] });
	expect(await repo.merge(rem)).toBe(true);
	expect(m.run.mock.calls[1][1]).toEqual({ env: env('Ana', 'ana@example.com') });
	rec('merge-unions-another-notes-ref-through-the-private-ref', 'merge', true);
});
test('all lists the noted commits and reads each note with one batched cat-file', async () => {
	m.attempt.mockResolvedValueOnce(`blob1 ${a}\nblob2 ${b}`);
	m.bytes.mockResolvedValueOnce(blobs([r1, 'garbage\n']));
	const r = await repo.all();
	expect([...r.keys()]).toEqual([a, b]);
	expect(r.get(a)).toMatchObject({ entries: [{ record: 'r1' }], problems: [] });
	expect(r.get(b)).toEqual({ entries: [], problems: ['note line 1 is not a valid history entry'] });
	expect(m.bytes.mock.calls).toEqual([[['cat-file', '--batch'], { input: 'blob1\nblob2\n' }]]);
	m.bytes.mockClear();
	m.attempt.mockResolvedValueOnce(undefined);
	expect([(await repo.all()).size, m.bytes.mock.calls.length]).toEqual([0, 0]);
	m.run.mockResolvedValueOnce(`100644 blob bb01\t${a}\n100644 blob bb02\t${b}`);
	m.bytes.mockResolvedValueOnce(blobs([r1, `${line('r2', b)}\n`]));
	expect((await repo.all(f)).size).toBe(2);
	expect(m.bytes).toHaveBeenCalledWith(['cat-file', '--batch'], { input: 'bb01\nbb02\n' });
	rec('all-reads-every-noted-commit', 'all', [a, b]);
});
test('verifications returns the valid verification entries of each note and skips other kinds, foreign commits and broken lines, 64 blobs at a time', async () => {
	const noteA = `${r1}not json\n{"schemaVersion":1,"kind":"reason","commit":"${a}"}\n${line('r2', b)}\n{"kind":"verification"}\n`;
	m.attempt.mockResolvedValueOnce(`blob1 ${a}\nblob2 ${b}`);
	m.bytes.mockResolvedValueOnce(blobs([noteA, `${line('r3', b)}\n`]));
	expect((await repo.verifications()).map((e) => e.record)).toEqual(['r1', 'r3']);
	const ids = Array.from({ length: 65 }, (_, i) => i.toString(16).padStart(40, '0'));
	m.attempt.mockResolvedValueOnce(ids.map((c, i) => `blob${i} ${c}`).join('\n'));
	m.bytes
		.mockReset()
		.mockResolvedValueOnce(blobs(ids.slice(0, 64).map((c, i) => `${line(`v${i}`, c)}\n`)))
		.mockResolvedValueOnce(blobs([`${line('v64', ids[64])}\n`]));
	expect(await repo.verifications()).toHaveLength(65);
	const shape = (s: string) => [s.endsWith('\n'), s.trim().split('\n').length];
	const want = [
		[true, 64],
		[true, 1]
	];
	expect(m.bytes.mock.calls.map(([, o]) => shape((o as { input: string }).input))).toEqual(want);
	rec('verifications-keeps-only-verification-entries-for-their-commit', 'verifications', 65);
});
