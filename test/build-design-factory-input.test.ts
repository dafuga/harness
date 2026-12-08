import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readApprovedBuildDesign } from '../src/commands/development-tooling/build-design-input/readApprovedBuildDesign';
import type { BuildDesignDecision } from '../src/commands/development-tooling/build-design-input/readApprovedBuildDesign.types';
import { resolveTrackerBuildDesignDecision } from '../src/commands/development-tooling/build-design-input/resolveTrackerBuildDesignDecision';
import { DOOR_LOCK_FIXTURE_PATH } from './support/factories/doorLockFixture';

const factoryFile = 'designs/factories/DoorLock/factory.json';
const factorySpecPath = 'specification/features/planned/factory-door-lock-input.md';
let root: string;

function git(...args: string[]): string {
	return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function put(path: string, text: string): void {
	mkdirSync(join(root, dirname(path)), { recursive: true });
	writeFileSync(join(root, path), text);
}

function commit(): string {
	git('add', '.');
	git('commit', '--quiet', '-m', 'fixture');
	return git('rev-parse', 'HEAD');
}

function seedApprovedFactory() {
	const rawFactory = readFileSync(DOOR_LOCK_FIXTURE_PATH, 'utf8');
	put(factoryFile, rawFactory);
	const reviewedCommit = commit();
	const factoryBlob = git('rev-parse', reviewedCommit + ':' + factoryFile);
	const decision: BuildDesignDecision = {
		item: 'facrev0001',
		decision: 'approved',
		revision: reviewedCommit,
		canvas: 'factories/DoorLock'
	};
	put(
		factorySpecPath,
		[
			'---',
			'approvalItem: ' + decision.item,
			'designRevision: ' + decision.revision,
			'designCanvas: ' + decision.canvas,
			'---',
			'',
			'| File | Role | Git blob |',
			'| --- | --- | --- |',
			`| factory.json | Factory specification | ${factoryBlob} |`,
			''
		].join('\n')
	);
	return { rawFactory, reviewedCommit, factoryBlob, decision, pinnedCommit: commit() };
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'build-design-factory-input-'));
	git('init', '--quiet');
	git('config', 'user.name', 'Fixture');
	git('config', 'user.email', 'fixture@example.test');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

it('accepts an approved factory design pinned to a commit and refuses one whose factory.json changed', async () => {
	const { rawFactory, reviewedCommit, factoryBlob, decision, pinnedCommit } = seedApprovedFactory();
	const approved = await readApprovedBuildDesign(
		root,
		factorySpecPath,
		async () => decision,
		pinnedCommit
	);
	expect(approved).toMatchObject({
		item: decision.item,
		canvas: 'factories/DoorLock',
		decision: 'approved',
		reviewedRevision: reviewedCommit,
		buildRevision: pinnedCommit
	});
	expect(approved.artboards).toEqual([{ path: factoryFile, blob: factoryBlob }]);

	put(factoryFile, rawFactory.replace('Toy door-lock state machine', 'Modified after approval'));
	const mutatedCommit = commit();
	await expect(
		readApprovedBuildDesign(root, factorySpecPath, async () => decision, mutatedCommit)
	).rejects.toThrow(/bytes do not match|factory/i);
});

it('resolves a tracker Approve decision pinned to designs/factories/<Name>', async () => {
	const { reviewedCommit, decision } = seedApprovedFactory();
	const factoryUrl = `https://github.com/dafuga/harness/tree/${reviewedCommit}/designs/factories/DoorLock`;
	const artifact = { links: [{ url: factoryUrl }] };
	const version = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	await expect(
		resolveTrackerBuildDesignDecision(decision.item, () => ({
			id: decision.item,
			resolved: true,
			needs_daniel: false,
			answered_by: 'Daniel via Hub',
			answer: 'Approve',
			question: `Review the design (${version})?`,
			repo: 'dafuga/harness',
			project: 'harness',
			attachments: [{ kind: 'design', url: factoryUrl }],
			planning: { artifacts: { design: artifact } }
		}))
	).resolves.toEqual(decision);
});
