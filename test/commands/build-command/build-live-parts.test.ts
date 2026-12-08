import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { runCommand } from '../../support/cli';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';
import { installTracker, item, releaseReview, reviewPlan } from './liveBuildTrackerFixture';
import { reviewItem } from './planApprovalFixture';

const child = fileURLToPath(new URL('./liveBuildChild.ts', import.meta.url));
const target = 'packages/hub/src/routes/lists/+page.svelte';
const branch = `build/${item}`;

let root = '';
let origin = '';
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
afterEach(() => {
	for (const folder of [root, origin]) rmSync(folder, { recursive: true, force: true });
});

/** The receipt branches origin holds, as `ls-remote` lists them: commit, tab, ref. */
const published = () => git('ls-remote', origin, 'refs/heads/build/*');
const localReceipt = () => `${git('rev-parse', branch)}\trefs/heads/${branch}`;

/** A repository whose commits hold the approved design, the published plan and its review. */
async function planRepo(answer = 'Approve') {
	root = await createTempDirectory('build-live-parts-');
	const plan = buildPlanFixture();
	const revision = plan.designRevision;
	const approved = { decision: 'approved', revision, artboards: [{ path: plan.artboards[0] }] };
	const result = { ...plan, folder: undefined, artboards: undefined };
	for (const folder of ['designs/pages', plan.folder, 'bin'])
		mkdirSync(join(root, folder), { recursive: true });
	writeFileSync(join(root, 'designs/pages/HubListsPage.json'), JSON.stringify(approved));
	writeFileSync(join(root, plan.folder, 'run.json'), JSON.stringify({ result }));
	writeFileSync(join(root, plan.folder, 'shared-1.png'), syntheticPng(31, 29));
	installTracker(root);
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'Harness Fixture');
	git('config', 'user.email', 'harness-fixture@example.invalid');
	git('add', 'designs', 'output');
	git('commit', '-qm', 'chore: plan');
	reviewPlan(root, git, answer);
	origin = await createTempDirectory('build-live-origin-');
	git('init', '-q', '--bare', origin);
	git('remote', 'add', 'origin', origin);
}

/** One live build entry, run as the CLI runs it: under Bun, in the repository, MOCK worker only. */
function live(...call: unknown[]) {
	const path = join(root, 'bin') + delimiter + process.env.PATH;
	const env = { PATH: path, HARNESS_ANALYTICS_DISABLED: '1', HARNESS_BUILD_MOCK_RUNNER: '1' };
	const all = { ...env, HARNESS_TRACKER_CONFIG: join(root, 'bin/tracker.json') };
	return runCommand(['bun', child, JSON.stringify(call)], root, false, all);
}
const start = (parts: string) =>
	live('start', 'page', 'HubListsPage', { from: item, target, parts });
const receipts = () => git('for-each-ref', '--format=%(refname)', 'refs/heads/build');
const stored = () => JSON.parse(git('show', `${branch}:build.json`)) as Record<string, unknown>;

/** A blocked build of the selected Pill, whose Pill has passed and landed since. */
function storeBlockedSelection() {
	const receipt = receiptFixture(buildPlanFixture(), { parts: 'Pill', concurrency: 12 });
	const build = receipt.taskBuild!;
	const passed = { result: 'pass' as const, detail: 'passed', minutes: 1, costUsd: 0 };
	build.parts[0].stages.push({ stage: 'tester', actor: 'harness task check', ...passed });
	Object.assign(build.parts[0], { module: 'hub.pill', checkpoint: 'beef', landed: 'f00d' });
	const inventory = { baseCommit: git('rev-parse', 'HEAD'), operation: 'create', target: null };
	const none = { specification: null, components: [], canvases: [] };
	const saved = { ...receipt, status: 'build-blocked', inventory: { ...inventory, ...none } };
	saved.taskBuild = { ...build, selected: ['Pill'], featureAdded: true };
	git('switch', '-q', '-c', branch);
	writeFileSync(join(root, 'build.json'), JSON.stringify(saved, null, 2) + '\n');
	git('add', 'build.json');
	git('commit', '-qm', 'chore: record Harness build progress');
	git('switch', '-q', 'main');
}

describe('harness build page --parts', () => {
	test('a plan Daniel has not approved is refused before the build has a receipt', async () => {
		await planRepo('Request changes');
		const refused = await start('Pill');
		expect(refused.exitCode).toBe(1);
		expect(refused.stderr).toContain('is not approved');
		expect(receipts()).toBe('');
	}, 120_000);

	test('a selection the plan cannot satisfy is refused before the build has a receipt', async () => {
		await planRepo();
		const unknown = await start('Pill, Nope');
		expect(unknown.exitCode).toBe(1);
		expect(unknown.stderr).toContain(
			'--parts names "Nope", which the plan does not have. The plan\'s parts are: "Pill", "List row", "Header", "Lists table", "HubListsPage".'
		);
		const open = await start('Lists table');
		expect(open.exitCode).toBe(1);
		expect(open.stderr).toContain('"Lists table" composes "List row". Add it to --parts.');
		expect(receipts()).toBe('');
	}, 120_000);

	test('the selection is in the first receipt, so an interrupted start resumes with it', async () => {
		await planRepo();
		// The tracker note fails right after the first receipt: no target is registered yet.
		const interrupted = await start(' Header ,Pill');
		expect(interrupted.stderr).toContain('Tracker note failed');
		expect(stored()).toMatchObject({
			status: 'recording-inventory',
			taskBuild: { selected: ['Pill', 'Header'] }
		});
		expect(git('rev-parse', 'main')).toBe(git('rev-parse', `${branch}~1`));
		// A run that ends in an error still leaves its receipt on origin.
		expect(published()).toBe(localReceipt());
	}, 120_000);

	test('a start refused after its receipt names the step that goes on, and that step works', async () => {
		await planRepo();
		// As on 8 Dec (#1410): the approval is only in the local history, which cannot be read
		// just after the build's own note. The first gate has passed and the receipt is written.
		const db = releaseReview(root);
		const refused = await start('Pill');
		expect(refused.exitCode).toBe(1);
		expect(refused.stderr).toContain(`The approval history of ${reviewItem} could not be read`);
		expect(stored()).toMatchObject({ status: 'awaiting-design' });
		// The start command would now answer "already exists": the refusal names the one that goes on.
		const next = `harness build continue ${item}`;
		expect(refused.stderr).toContain(next);
		expect(refused.stderr).not.toContain('Run the command again');
		// The same start again is refused for the record it left, and names the same step.
		const again = await start('Pill');
		expect(again.stderr).toContain(`Build ${item} already exists (awaiting-design)`);
		expect(again.stderr).toContain(next);
		// With the history readable again, that step passes the gate and the build begins its part.
		renameSync(db + '.written', db);
		const resumed = await live('continue', item);
		expect(resumed.exitCode).toBe(0);
		expect(JSON.parse(resumed.stdout).taskBuild.parts[0].stages).not.toHaveLength(0);
		expect(stored().status).not.toBe('awaiting-design');
	}, 120_000);
});

describe('harness build continue on a build of selected parts', () => {
	test('keeps the stored selection, stores a new --concurrency and starts no other part', async () => {
		await planRepo();
		storeBlockedSelection();
		const head = git('rev-parse', 'HEAD');
		const refused = await live('continue', item, { concurrency: '0' });
		expect(refused.stderr).toContain('--concurrency must be a positive whole number.');
		expect(stored()).toMatchObject({ status: 'build-blocked', taskBuild: { concurrency: 12 } });
		const resumed = JSON.parse((await live('continue', item, { concurrency: '3' })).stdout);
		expect(resumed).toMatchObject({
			status: 'parts-built',
			taskBuild: { selected: ['Pill'], concurrency: 3 }
		});
		expect(stored()).toEqual(resumed);
		// The finished run pushed the receipt branch itself.
		expect(published()).toBe(localReceipt());
		// The MOCK build ends with its sheet too: the PNG beside the tester's folder, or the reason
		// a computer without the browser gave. Either is in the receipt; neither changed the verdict.
		const sheet = /\.cache\/harness\/part-tester\/HubListsPage\/run-test\/sheet\.png$/;
		expect([{ path: expect.stringMatching(sheet) }, { reason: expect.any(String) }]).toContainEqual(
			resumed.taskBuild.sheet
		);
		// Nothing was registered or landed for the parts left out: the source branch did not move.
		expect(git('rev-parse', 'HEAD')).toBe(head);
		const rest = resumed.taskBuild.parts.slice(1) as { module?: string; stages: unknown[] }[];
		expect(rest.every((part) => !part.module && !part.stages.length)).toBe(true);
		// A finished selection stays finished: continue returns the receipt and builds nothing.
		expect(JSON.parse((await live('continue', item)).stdout)).toEqual(resumed);
		expect(stored()).toEqual(resumed);
	}, 120_000);
});

describe('publishing the receipt branch', () => {
	test('status only reads; cancel writes the receipt and pushes it', async () => {
		await planRepo();
		storeBlockedSelection();
		expect((await live('status', item)).exitCode).toBe(0);
		expect(published()).toBe('');
		expect((await live('cancel', item)).exitCode).toBe(0);
		expect(published()).toBe(localReceipt());
		expect(stored()).toMatchObject({ status: 'cancelled' });
	}, 120_000);

	test('an adoption run publishes the receipt it leaves, a refused one too', async () => {
		await planRepo();
		storeBlockedSelection();
		const refused = await live('adopt', item, { part: 'Nope' });
		expect(refused.exitCode).toBe(1);
		expect(published()).toBe(localReceipt());
	}, 120_000);

	test('a push origin refuses is reported, never forced, and does not fail the run', async () => {
		await planRepo();
		storeBlockedSelection();
		const tree = git('rev-parse', 'main^{tree}');
		const other = git('commit-tree', tree, '-m', 'chore: another computer');
		git('push', '-q', 'origin', `${other}:refs/heads/${branch}`);
		const cancelled = await live('cancel', item);
		expect(cancelled.exitCode).toBe(0);
		expect(cancelled.stderr).toContain(`Receipt branch ${branch} was not pushed to origin`);
		expect(published()).toBe(`${other}\trefs/heads/${branch}`);
		expect(stored()).toMatchObject({ status: 'cancelled' });
	}, 120_000);

	test('a MOCK run pushes nothing to a network remote', async () => {
		await planRepo();
		storeBlockedSelection();
		git('remote', 'set-url', 'origin', 'https://example.invalid/harness.git');
		const cancelled = await live('cancel', item);
		expect(cancelled.exitCode).toBe(0);
		expect(cancelled.stderr).toContain(`MOCK: receipt branch ${branch} is not pushed`);
		expect(published()).toBe('');
	}, 120_000);
});
