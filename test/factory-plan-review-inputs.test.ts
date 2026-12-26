import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { realpathSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempDir } from './support/temporary';

const review = { id: 'publish-and-post-review', inputs: ['shared component marks'] };
const shared = 'plan-shared output: shared components';

test('the generated plan review receives the settled component marks after the table check', async () => {
	const { mergeStepOutputs, factoryStepInput } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	const { executePublishAndPostReview } =
		await import('../output/built-factories/UIPlanFactory/steps/publish-and-post-review/publish-and-post-review');
	const marks = [{ name: 'ListRow', sections: ['Home'], library: 'ListRow' }];
	const bag = { 'plan.txt': 'Build Plan: HomePage', 'plan.md': '# HomePage' };
	mergeStepOutputs(bag, { [shared]: marks });
	mergeStepOutputs(bag, { 'check.json': { status: 'passed' }, 'run.json': { name: 'HomePage' } });
	const input = factoryStepInput(bag, review, []);
	const commit = vi.fn(async () => ({ ok: true, commit: 'a'.repeat(40) }));
	const ok = async () => ({ ok: true });
	const result = await executePublishAndPostReview(input, {
		'git.commit': commit,
		'git.push-registry': ok,
		'git.push-build-plans': ok,
		'tracker.flag-review': ok
	});
	expect(input['shared component marks']).toEqual(marks);
	expect(result['local commit']).toBe('a'.repeat(40));
	expect(commit).toHaveBeenCalledOnce();
});

test('only a component list can supply missing marks, never an extra path or ref', async () => {
	const { factoryStepInput } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	for (const value of [[], ['src/other.ts'], { ref: 'other' }, [null], [[]]]) {
		expect(
			factoryStepInput({ [shared]: value }, review, [])['shared component marks']
		).toBeUndefined();
	}
	const explicit = [{ name: 'existing' }];
	const input = { [shared]: [{ name: 'ListRow' }], 'shared component marks': explicit };
	expect(factoryStepInput(input, review, [])['shared component marks']).toBe(explicit);
});

test('plan commit resolves all four filenames under the actual run directory', async () => {
	await withTempDir('plan-output-', async (temp) => {
		const root = realpathSync(temp);
		const git = (...args: string[]) =>
			execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
		git('init', '-q');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		git('commit', '--allow-empty', '-qm', 'root');
		const host = hostOutsideAdapter(root, join(root, 'out'));
		const paths = ['plan.txt', 'plan.md', 'check.json', 'run.json'];
		const prefix = 'output/build-plans/NumberTile/run-1/';
		for (const name of paths)
			await host('filesystem.write-plan', 'write-plan', { path: prefix + name, content: 'data' });
		await expect(
			host('git.commit', 'commit', { paths: ['other.txt'], message: 'reject' })
		).rejects.toThrow();
		await host('git.commit', 'commit', { paths, message: 'Publish plan: NumberTile' });
		expect(git('ls-tree', '-r', '--name-only', 'HEAD').split('\n')).toEqual(
			paths.map((p) => 'out/files/' + prefix + p).sort()
		);
	});
});
