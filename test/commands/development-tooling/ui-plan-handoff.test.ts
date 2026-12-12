import { afterEach, expect, test, vi } from 'vitest';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { factoryRepos, git } from '../../support/factories/factoryDesignRepo';
import { uiProject, publicUi } from '../../support/factories/uiPlanProject';

vi.mock('../../../src/commands/development-tooling/factory-command/factoryPlanTable', () => ({
	shootSheetPng: async (_root: string, _html: string, _width: number, file: string) =>
		writeFileSync(file, 'synthetic-capture')
}));
const repos = factoryRepos();
const original = process.exitCode;
afterEach(() => {
	process.exitCode = original;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	repos.cleanup();
});

test('public plan persists the build input in local Git before build', async () => {
	const root = repos.make('ui-plan-public-');
	uiProject(root);
	vi.spyOn(process, 'cwd').mockReturnValue(root);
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
	const commit = git(root, 'rev-parse', 'HEAD');
	const published = git(
		root,
		'--git-dir=origin.git',
		'rev-parse',
		'refs/harness/build-plans/' + commit
	);
	expect(published).toBe(commit);
	expect(readFileSync(join(root, 'tracker.log'), 'utf8')).toContain('testitem');
}, 30000);

test('live UI build refuses an unbound request before accessing the tracker or repository', async () => {
	const root = repos.make('ui-unbound-');
	uiProject(root);
	vi.spyOn(process, 'cwd').mockReturnValue(root);
	await expect(publicUi('build', [])).rejects.toThrow(/planPath/);
	expect(git(root, 'branch', '--list', 'build/*')).toBe('');
});
