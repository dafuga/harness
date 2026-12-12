import { source, stubBundle, verifyNewTarget } from '../../support/factories/uiBuildNewTarget';
import { inventory, verifyFieldGuard } from '../../support/factories/uiBuildFields';
import { fakeBrowser, rendered, verifyBlank } from '../../support/factories/uiBuildEye';
import { afterEach, expect, test, vi } from 'vitest';
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { factoryRepos, git } from '../../support/factories/factoryDesignRepo';
import {
	verifyInitialResume,
	verifyDesignFacts,
	verifyApiGuard
} from '../../support/factories/uiBuildDesign';
import { uiProject, publicUi } from '../../support/factories/uiPlanProject';

vi.mock('../../../src/commands/development-tooling/factory-command/factoryPlanTable', () => ({
	shootSheetPng: async (
		_root: string,
		_html: string,
		size: number | { width: number; height: number },
		file: string
	) => {
		const viewport = typeof size === 'number' ? { width: size, height: 844 } : size;
		writeFileSync(file, PNG.sync.write(new PNG({ ...viewport, fill: true })));
	}
}));
// Only replace external browser observations and the Bun runtime bundler under Node.
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	hostname: () => 'harbor-mbp-2.local'
}));
vi.mock('../../../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch: async () => fakeBrowser() })
}));

const repos = factoryRepos();
const original = process.exitCode;
const initialRoot = process.cwd();
afterEach(() => {
	process.exitCode = original;
	if (process.cwd() !== initialRoot) process.chdir(initialRoot);
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	repos.cleanup();
});

const planSource = String.raw`<section data-part="cart-summary">
	Cart · "Café" C:\checkout\new
</section>`;
function verifyBuild(root: string, commit: string, sha: string, checkout: string) {
	const remote = (...args: string[]) => git(root, '--git-dir=origin.git', ...args);
	const branch = 'refs/heads/build/testitem';
	const tip = remote('rev-parse', branch);
	expect(git(root, 'rev-parse', branch)).toBe(tip);
	expect(remote('rev-parse', tip + '~~~')).toBe(commit);
	const waveCommit = remote('rev-parse', tip + '~');
	const receipt = JSON.parse(remote('show', tip + ':build.json'));
	const parts = ['cart-summary', 'PayButton'];
	const paths = ['src/Checkout.svelte', 'src/PayButton.svelte'];
	expect(receipt).toMatchObject({
		item: 'testitem',
		status: 'completed',
		planCommit: commit,
		planSha256: sha,
		parts,
		paths,
		waveCommit,
		testFactoryPassed: true,
		resumable: false,
		mock: false
	});
	expect(remote('rev-parse', waveCommit + ':build.json')).toBe(
		remote('rev-parse', tip + '~~:build.json')
	);
	const registry = JSON.parse(remote('show', tip + ':component-registry.json'));
	expect(registry['landed-parts']).toEqual(parts);
	const args = ['--git-dir=origin.git', 'cat-file', 'blob', tip + ':' + paths[0]];
	expect(execFileSync('git', args, { cwd: root })).toEqual(Buffer.from(checkout));
	const files = paths.map((path, i) => {
		const content = remote('show', tip + ':' + path);
		expect(content).toContain('data-part="' + parts[i] + '"');
		return { path, content };
	});
	const codeSha256 = createHash('sha256').update(JSON.stringify({ files })).digest('hex');
	for (const [i, part] of parts.entries())
		expect(registry.components[part]).toMatchObject({
			part,
			path: paths[i],
			planSha256: sha,
			codeSha256
		});
	expect(git(root, 'rev-parse', 'HEAD')).toBe(commit);
	expect(git(root, 'diff', '--name-only', 'HEAD', '--', 'src')).toBe('');
}

async function publishPlan(root: string) {
	const plan = await publicUi('plan', [
		'--manifest',
		join(root, 'manifest.json'),
		'--inputs',
		join(root, 'inputs.json'),
		'--from',
		'testitem'
	]);
	const fail = plan.steps.find((s: { status: string }) => s.status === 'failed');
	expect(plan.status, JSON.stringify(fail)).toBe('passed');
	const source = JSON.parse(readFileSync(join(root, 'inputs.json'), 'utf8'));
	const observed = JSON.parse(readFileSync(join(root, 'fake-bin/compared.json'), 'utf8'));
	expect(observed).toEqual(source['earlier approved board']);
	expect(observed).toMatchObject({ decision: 'approved', approvalItem: expect.any(String) });
	expect(observed.artboards).toHaveLength(2);
	const commit = git(root, 'rev-parse', 'HEAD');
	const published = git(
		root,
		'--git-dir=origin.git',
		'rev-parse',
		'refs/harness/build-plans/' + commit
	);
	expect(published).toBe(commit);
	const paths = git(root, 'ls-tree', '-r', '--name-only', commit)
		.split('\n')
		.filter((p) => p.endsWith('/plan.json'));
	expect(paths).toHaveLength(1);
	const path = paths[0];
	const actual = readFileSync(join(root, path));
	expect(JSON.parse(actual.toString())).toMatchObject({
		name: 'synthetic',
		item: 'testitem',
		shared: [
			{
				name: 'PayButton',
				path: 'src/PayButton.svelte',
				componentName: 'PayButton',
				content: 'Pay now',
				sharedDependencies: []
			}
		],
		parts: ['cart-summary', 'PayButton']
	});
	const sheetPath = path.replace(/plan.json$/, 'parts-sheet.png');
	const sheet = readFileSync(join(root, sheetPath));
	expect(PNG.sync.read(sheet).height).toBeGreaterThan(100);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', commit + ':' + sheetPath)).toBe(
		git(root, 'hash-object', sheetPath)
	);
	const sha = createHash('sha256').update(actual).digest('hex');
	return { commit, sha, path, actual };
}

test('public plan persists the build input in local Git before build', async () => {
	const root = repos.make('ui-plan-public-');
	uiProject(root);
	process.chdir(root);
	const { commit, sha, path, actual } = await publishPlan(root);
	const inputs = ['planPath=' + path, 'planCommit=' + commit, 'planSha256=' + sha];
	const request = inputs.flatMap((value) => ['--input', value]);
	await expect(publicUi('build', [...request, '--parts', 'not-in-plan'])).rejects.toThrow(
		/parts differ/
	);
	await expect(
		publicUi('build', [...request, '--input', 'planSha256=' + '0'.repeat(64)])
	).rejects.toThrow(/planSha256 differs/);
	await expect(publicUi('build', [...request, '--from', 'different'])).rejects.toThrow(/source/);
	await expect(publicUi('build', [...request, '--item', 'other'])).rejects.toThrow(/Tracker item/);
	writeFileSync(join(root, path), Buffer.concat([actual, Buffer.from(' ')]));
	await expect(publicUi('build', request)).rejects.toThrow(/local plan/);
	writeFileSync(join(root, path), actual);
	expect(git(root, 'branch', '--list', 'build/*')).toBe('');
	stubBundle();
	const release = await verifyInitialResume(root, request, { commit, sha, path });
	rendered.mockClear();
	await verifyApiGuard(root, release);
	expect(rendered).not.toHaveBeenCalled();
	await verifyBlank(root, release);
	const output = join(root, 'resumed');
	const build = await publicUi('build', [...release.args, '--mode', 'resume', '--out', output]);
	const failure = build.steps.find((s: { status: string }) => s.status === 'failed');
	expect(build.status, JSON.stringify(failure)).toBe('passed');
	verifyBuild(root, commit, sha, planSource);
	verifyDesignFacts(root, release);
	expect(readFileSync(join(root, 'tracker.log'), 'utf8')).toContain('testitem');
}, 45000);

test('live UI build refuses an unbound request before accessing the tracker or repository', async () => {
	const root = repos.make('ui-unbound-');
	uiProject(root);
	process.chdir(root);
	await expect(publicUi('build', [])).rejects.toThrow(/planPath/);
	expect(git(root, 'branch', '--list', 'build/*')).toBe('');
});

test('public resume rejects fields absent from pinned item types before browser or wave', async () => {
	const root = repos.make('ui-field-public-');
	uiProject(root);
	process.chdir(root);
	inventory(root);
	const plan = await publishPlan(root);
	rendered.mockClear();
	await verifyFieldGuard(root, plan);
	expect(rendered).not.toHaveBeenCalled();
}, 30000);

test.each([true, false])(
	'public new target has only trusted contract metadata (populated=%s)',
	async (populated) => {
		const root = repos.make('ui-new-public-');
		uiProject(root);
		process.chdir(root);
		git(root, 'rm', '-q', 'src/Checkout.svelte');
		git(root, 'commit', '-qm', 'chore: synthetic new target');
		const plan = await publishPlan(root);
		stubBundle();
		await verifyNewTarget(root, plan, populated);
		verifyBuild(root, plan.commit, plan.sha, source);
	},
	30000
);
