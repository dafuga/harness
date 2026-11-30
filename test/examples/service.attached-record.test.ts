import { createHash } from 'node:crypto';
import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { EvidenceFile } from '../../src/core/git-source-history/historyTypes';
import type { AttachedRecordDescriptor } from '../../src/services/verification-evidence/history-status-service/attached-record-service/AttachedRecordService.types';

const { tree, lfsRead } = vi.hoisted(() => ({
	tree: {
		exists: vi.fn(async () => true),
		contains: vi.fn(async () => true),
		read: vi.fn(),
		readMany: vi.fn(),
		git: { attempt: vi.fn() }
	},
	lfsRead: vi.fn()
}));
vi.mock(
	'../../src/repositories/verification-evidence/evidence-branch-repository/EvidenceBranchRepository',
	() => ({ EvidenceBranchRepository: vi.fn(() => ({ tree })) })
);
vi.mock('../../src/adapters/git-source-history/LfsAdapter', () => ({
	LfsAdapter: vi.fn(() => ({ read: lfsRead }))
}));
import { AttachedRecordService } from '../../src/services/verification-evidence/history-status-service/attached-record-service/AttachedRecordService';

type Opts = { retainMedia?: boolean };
const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const buf = (s: string) => Buffer.from(s);
const COMMIT = 'a'.repeat(40);
const R1 = 'records/r1';
const I = 'metadata-only' as const;
const ptr = { commit: COMMIT, path: R1, manifest: sha(buf('manifest-bytes')) };
const noCommit = 'evidence commit aaaaaaa is not available; run harness history fetch';
const okFile: EvidenceFile = { path: 'ok.txt', sha256: sha('hello'), bytes: 5, storage: 'git' };
const lfsPtr = (oid: string, sz: number) =>
	buf(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${sz}\n`);
const svc = (within?: string | null, o?: Opts) => new AttachedRecordService('/repo', within, o);
const meta = (problems: string[], p = ptr) => ({ pointer: p, integrity: I, problems });
const desc = (files: EvidenceFile[], p: string[] = []): AttachedRecordDescriptor => ({
	...meta([...p]),
	manifest: {
		schemaVersion: 1,
		record: 'rec1',
		source: { commit: COMMIT, tree: 'b'.repeat(40) },
		status: 'passed',
		files
	}
});
const load = (d: AttachedRecordDescriptor, b?: [string, Buffer][], o?: Opts) => {
	const s = svc(undefined, o);
	vi.spyOn(s, 'describe').mockResolvedValue(d);
	if (b) tree.readMany.mockResolvedValueOnce(new Map(b));
	return s.load(ptr);
};
const rec = (state: string, fn: 'describe' | 'load', output: unknown) =>
	recordExampleCases(
		{
			unitId: 'service.attached-record',
			symbol: `AttachedRecordService.${fn}`,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: state, input: { pointer: ptr }, output }]
	);

beforeEach(() => {
	vi.restoreAllMocks();
	tree.exists.mockReset().mockResolvedValue(true);
	tree.contains.mockReset().mockResolvedValue(true);
	[tree.read, tree.readMany, tree.git.attempt, lfsRead].forEach((fn) => fn.mockReset());
});
test('Says the evidence commit is not available when the evidence branch lacks it', async () => {
	tree.exists.mockResolvedValueOnce(false);
	const out = await svc().describe(ptr);
	expect(out).toEqual(meta([noCommit]));
	expect(tree.exists).toHaveBeenCalledWith(COMMIT);
	expect(tree.read).not.toHaveBeenCalled();
	expect(tree.git.attempt).not.toHaveBeenCalled();
	rec('describe-reports-missing-evidence-commit', 'describe', out);
});
test('Refuses a pointer outside the pinned evidence history', async () => {
	const refused = meta(['evidence commit is not part of the pinned evidence']);
	const pin = 'p'.repeat(40);
	expect(await svc(null).describe(ptr)).toEqual(refused);
	expect(tree.contains).not.toHaveBeenCalled();
	tree.contains.mockResolvedValueOnce(false);
	expect(await svc(pin).describe(ptr)).toEqual(refused);
	expect(tree.contains).toHaveBeenCalledTimes(1);
	expect(tree.contains).toHaveBeenCalledWith(pin, COMMIT);
	tree.contains.mockResolvedValueOnce(true);
	tree.git.attempt.mockResolvedValueOnce(undefined);
	await svc(pin).describe(ptr);
	expect(tree.git.attempt).toHaveBeenCalled();
	rec('describe-checks-the-pinned-evidence', 'describe', refused);
});
test('Rejects a manifest that is missing, too small or does not hash to the pointer', async () => {
	const s = svc();
	const expected = meta(['manifest does not match the hash in the note']);
	tree.git.attempt.mockResolvedValueOnce('16');
	tree.read.mockResolvedValueOnce(buf('not the manifest'));
	expect(await s.describe(ptr)).toEqual(expected);
	expect(tree.git.attempt).toHaveBeenCalledWith([
		'cat-file',
		'-s',
		`${COMMIT}:${R1}/manifest.json`
	]);
	expect(tree.read).toHaveBeenCalledWith(COMMIT, `${R1}/manifest.json`);
	tree.read.mockClear();
	tree.git.attempt.mockResolvedValueOnce(undefined);
	expect(await s.describe(ptr)).toEqual(expected);
	expect(tree.read).not.toHaveBeenCalled();
	for (const size of ['0', '134217729']) {
		tree.git.attempt.mockResolvedValueOnce(size);
		expect(await s.describe(ptr)).toEqual(expected);
	}
	rec('describe-checks-the-manifest-hash', 'describe', expected);
});
test('Reports a manifest that hashes correctly but is not a valid manifest', async () => {
	const s = svc();
	let out: unknown;
	for (const raw of ['{}', 'xx']) {
		const p = { ...ptr, manifest: sha(raw) };
		tree.git.attempt.mockResolvedValueOnce('2');
		tree.read.mockResolvedValueOnce(buf(raw));
		out = await s.describe(p);
		expect(out).toEqual(meta(['manifest is not valid'], p));
	}
	rec('describe-rejects-an-invalid-manifest', 'describe', out);
});
test('Shares one pending load between callers with the same pointer', async () => {
	tree.exists.mockResolvedValue(false);
	const s = svc();
	const first = s.load(ptr);
	expect(first).toBe(s.load({ ...ptr }));
	const out = await first;
	expect(out.problems).toEqual([noCommit]);
	expect(out.files).toEqual(new Map());
	expect(tree.exists).toHaveBeenCalledTimes(1);
	await s.load({ ...ptr, path: 'records/r2' });
	expect(tree.exists).toHaveBeenCalledTimes(2);
	rec('load-reads-each-record-once', 'load', out.problems);
});
test('Keeps matching git files and reports missing or altered ones', async () => {
	const bad: EvidenceFile = { path: 'bad.txt', sha256: sha('expected'), bytes: 8, storage: 'git' };
	const gone: EvidenceFile = { path: 'gone.txt', sha256: sha('x'), bytes: 1, storage: 'git' };
	const okBlob: [string, Buffer] = [`${R1}/ok.txt`, buf('hello')];
	const badBlob: [string, Buffer] = [`${R1}/bad.txt`, buf('tampered')];
	const mixed = await load(desc([okFile, bad, gone]), [okBlob, badBlob]);
	const expectedPaths = ['ok.txt', 'bad.txt', 'gone.txt'].map((f) => `${R1}/${f}`);
	expect(tree.readMany).toHaveBeenCalledTimes(1);
	expect(tree.readMany).toHaveBeenCalledWith(COMMIT, expectedPaths);
	const probs = [
		'bad.txt does not match its manifest',
		'gone.txt is missing from the evidence branch'
	];
	expect(mixed.problems).toEqual(probs);
	const filesMap = new Map([
		['ok.txt', buf('hello')],
		['bad.txt', buf('tampered')]
	]);
	expect(mixed.files).toEqual(filesMap);
	expect(mixed.files.has('gone.txt')).toBe(false);
	const okDesc = desc([okFile]);
	expect(await load(okDesc, [okBlob])).toEqual({
		...okDesc,
		files: new Map([['ok.txt', buf('hello')]])
	});
	rec('load-verifies-git-files-against-the-manifest', 'load', mixed.problems);
});
test('Validates an LFS pointer and the local media bytes', async () => {
	const media = buf('video-bytes');
	const clip: EvidenceFile = {
		path: 'clip.mp4',
		sha256: sha(media),
		bytes: media.length,
		storage: 'lfs'
	};
	const valid = lfsPtr(clip.sha256, media.length);
	const run = (blob: Buffer, lfsBytes?: Buffer) => {
		lfsRead.mockReset().mockResolvedValueOnce(lfsBytes);
		return load(desc([clip]), [[`${R1}/clip.mp4`, blob]]);
	};
	const ok = await run(valid, media);
	expect(ok.problems).toEqual([]);
	expect(ok.files.get('clip.mp4')).toEqual(media);
	expect(lfsRead).toHaveBeenCalledTimes(1);
	expect(lfsRead).toHaveBeenCalledWith(clip.sha256);
	for (const bad of [buf('not-a-pointer'), lfsPtr(clip.sha256, 999)]) {
		expect((await run(bad)).problems).toEqual(['clip.mp4 does not match its manifest']);
		expect(lfsRead).not.toHaveBeenCalled();
	}
	const missing = await run(valid, undefined);
	const noLfs = 'media clip.mp4 is not available locally; run harness history fetch';
	expect(missing.problems).toEqual([noLfs]);
	expect(missing.files.size).toBe(0);
	const badHash = 'media clip.mp4 does not match its recorded hash';
	expect((await run(valid, buf('other-bytes'))).problems).toEqual([badHash]);
	rec('load-checks-media-through-its-lfs-object', 'load', ok.problems);
});
test('Returns the descriptor problems without reading any file, and can drop media after checking', async () => {
	const noManifest = meta(['manifest is not valid']);
	expect(await load(noManifest)).toEqual({ ...noManifest, files: new Map() });
	expect(tree.readMany).not.toHaveBeenCalled();
	const withProb = await load(desc([], ['x']));
	expect(withProb.problems).toEqual(['x']);
	expect(withProb.files).toEqual(new Map());
	expect(tree.readMany).not.toHaveBeenCalled();
	const drop = (s: string) =>
		load(desc([okFile]), [[`${R1}/ok.txt`, buf(s)]], { retainMedia: false });
	const dropOk = await drop('hello');
	expect(dropOk.problems).toEqual([]);
	expect(dropOk.files.size).toBe(0);
	const dropBad = await drop('tampered');
	expect(dropBad.problems).toEqual(['ok.txt does not match its manifest']);
	expect(dropBad.files.size).toBe(0);
	rec('load-does-not-read-blobs-when-the-descriptor-has-problems', 'load', dropOk.files.size);
});
