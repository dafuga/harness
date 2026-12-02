import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readApprovedBuildDesign } from '../src/commands/development-tooling/build-design-input/readApprovedBuildDesign';
import type { BuildDesignDecision } from '../src/commands/development-tooling/build-design-input/readApprovedBuildDesign.types';
import { measureWorkload } from './support/measureWorkload';

const inputPath = 'specification/features/planned/harness-build-lists-input.md';
const designDir = 'designs/lists/';
const boards = ['ListDesktop.html', 'ListPhone.html', 'ListCardStates.html', 'AgentRowStates.html'];
let root: string;
let decision: BuildDesignDecision;
let input: string;

function git(...args: string[]) {
	return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function put(path: string, text: string) {
	mkdirSync(join(root, dirname(path)), { recursive: true });
	writeFileSync(join(root, path), text);
}

function commit() {
	git('add', '.');
	git('commit', '--quiet', '-m', 'fixture');
	return git('rev-parse', 'HEAD');
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'build-design-input-'));
	git('init', '--quiet');
	git('config', 'user.name', 'Fixture');
	git('config', 'user.email', 'fixture@example.test');
	for (const file of ['canvas.json', ...boards])
		put(designDir + file, readFileSync(designDir + file, 'utf8'));
	decision = { item: 'rkvbena0rh', decision: 'approved', revision: commit(), canvas: 'lists' };
	input = readFileSync(inputPath, 'utf8').replace(
		/^designRevision: .+$/m,
		'designRevision: ' + decision.revision
	);
	put(inputPath, input);
	commit();
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

it('binds the independent decision and all four #779 artboards to the selected commit', async () => {
	const base = git('rev-parse', 'HEAD');
	put(designDir + boards[0], 'uncommitted editor contents');
	await measureWorkload('command.development-tooling-build', 'read-approved-design', async () => {
		const result = await readApprovedBuildDesign(root, inputPath, async (item) => {
			expect(item).toBe(decision.item);
			return decision;
		});
		expect(result).toMatchObject({
			buildRevision: base,
			reviewedRevision: decision.revision,
			inputPath,
			decision: 'approved'
		});
		expect(result.artboards).toEqual(
			boards.map((file) => ({
				path: designDir + file,
				blob: git('rev-parse', base + ':' + designDir + file)
			}))
		);
	});
});

it('requires a matching approved tracker decision and canvas', async () => {
	for (const mismatch of [
		null,
		{ ...decision, item: 'elsewhere' },
		{ ...decision, canvas: 'different' },
		{ ...decision, decision: 'pending' as const },
		{ ...decision, decision: 'rejected' as const }
	]) {
		await expect(readApprovedBuildDesign(root, inputPath, () => mismatch)).rejects.toThrow(
			/tracker decision/
		);
	}
});

it('checks the reviewed revision and the build revision independently', async () => {
	const original = git('rev-parse', 'HEAD');
	put(designDir + boards[0], 'changed');
	const changed = commit();
	await expect(readApprovedBuildDesign(root, inputPath, () => decision)).rejects.toThrow(
		/bytes do not match/
	);
	await expect(
		readApprovedBuildDesign(root, inputPath, () => ({ ...decision, revision: changed }), original)
	).rejects.toThrow(/bytes do not match/);
});

it('accepts only full revision IDs and correctly pinned declared artboards', async () => {
	const blob = git('rev-parse', 'HEAD:' + designDir + boards[0]);
	for (const [before, after, message] of [
		['designRevision: ' + decision.revision, 'designRevision: HEAD', 'full Git object ID'],
		[blob, '0'.repeat(blob.length), 'bytes do not match'],
		[boards[0] + ' ', 'Unknown.html ', 'absent from the canvas'],
		[boards[0] + ' ', boards[1] + ' ', 'Duplicate artboard'],
		[boards[0] + ' ', '../outside.html ', 'Invalid artboard table row']
	]) {
		put(inputPath, input.replace(before, after));
		commit();
		await expect(readApprovedBuildDesign(root, inputPath, () => decision)).rejects.toThrow(message);
	}
});
