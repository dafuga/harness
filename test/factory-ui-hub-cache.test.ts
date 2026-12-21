import { readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { hubStyles } from '../src/commands/development-tooling/factory-command/factoryUiHubCss';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import { planPath, put, setup } from './support/uiHubCss';

const prefix = '.cache/harness/';
const run = '12345678-ABCD-4000-ABCD-123456789012';
const published = [
	'tasks-' + run + '/files/output/build-plans/Tasks/run-1/plan.json',
	'sample/terra-' + run + '/files/output/build-plans/Projects/run-1/plan.json',
	'sample/plan-' + run + '/files/output/build-plans/Settings/run-1/plan.json'
];

function commitPaths(repo: TemporaryRepo, paths: string[]) {
	const source = readFileSync(join(repo.root, planPath), 'utf8');
	for (const path of paths) put(repo.root, path, source);
	repo.git('add', '-f', '--', ...paths);
	repo.git('commit', '-qm', 'publish synthetic plans');
	return repo.git('rev-parse', 'HEAD');
}

test.each(published)('verifies light styles using the pinned cache plan at %s', (relative) =>
	withTempRepo((repo) => {
		const req = setup(repo);
		const path = prefix + relative;
		const planCommit = commitPaths(repo, [path]);
		const pinned = { ...req, planCommit, planPath: path };
		put(repo.root, path, 'untrusted worktree bytes');
		const styles = hubStyles(repo.root, pinned, req);
		expect(styles?.theme).toBe('light');
		expect(styles?.css).toContain('.from-hub');
		expect(styles?.css).toContain('--hx-color-background:#f2efe3');
		expect(() => hubStyles(repo.root, { ...pinned, planCommit: req.planCommit }, req)).toThrow();
		expect(() => hubStyles(repo.root, { ...pinned, planSha256: '0'.repeat(64) }, req)).toThrow();
		expect(() =>
			hubStyles(repo.root, pinned, { ...req, target: 'packages/hub/src/Other.svelte' })
		).toThrow();
	})
);

test('refuses other hidden paths even with a matching regular plan blob', () =>
	withTempRepo((repo) => {
		const req = setup(repo);
		const paths = [
			'.cache/other/run/plan.json',
			'.cache/harness-extra/run/plan.json',
			'.cache/Harness/run/plan.json',
			'.hidden/harness/run/plan.json',
			'nested/' + prefix + 'run/plan.json',
			prefix + '.hidden/run/plan.json',
			prefix + prefix + 'run/plan.json',
			prefix + 'plan.json'
		];
		const planCommit = commitPaths(repo, paths);
		for (const path of paths) {
			expect(
				() => hubStyles(repo.root, { ...req, planCommit, planPath: path }, req),
				path
			).toThrow();
		}
	}));

test('rejects absolute paths, traversal, extra separators and a committed symlink', () =>
	withTempRepo((repo) => {
		const req = setup(repo);
		const path = prefix + 'run/plan.json';
		commitPaths(repo, [path]);
		const link = prefix + 'linked/plan.json';
		put(repo.root, prefix + 'linked/other.json', '{}');
		symlinkSync('../run/plan.json', join(repo.root, link));
		repo.git('add', '-f', '--', link);
		repo.git('commit', '-qm', 'pin link');
		const planCommit = repo.git('rev-parse', 'HEAD');
		const paths = [
			link,
			join(repo.root, path),
			'/' + path,
			'./' + path,
			prefix + 'run/../run/plan.json',
			prefix + './run/plan.json',
			prefix + '/run/plan.json',
			prefix + '../../plans/plan.json',
			prefix + 'run\\plan.json'
		];
		for (const planPath of paths) {
			expect(() => hubStyles(repo.root, { ...req, planCommit, planPath }, req), planPath).toThrow();
		}
	}));

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
test('the approved Hub prototype resolves Plans by name and reads the pinned AppShell styles', () => {
	const path = 'output/build-plans/prototypes/harness-hub/plan.json';
	const root = process.cwd();
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	const planCommit = git('rev-parse', 'HEAD');
	const planSha256 = createHash('sha256')
		.update(execFileSync('git', ['show', planCommit + ':' + path]))
		.digest('hex');
	const input = { planCommit, planPath: path, planSha256 };
	const part = 'PlansPage';
	const target = 'packages/reports/src/components/projects-sessions/hub-home/PlansPage.svelte';
	const css = hubStyles(root, input, { part, target })?.css;
	expect(css).toContain('.oh-page');
	expect(css).toContain('.hs-sidebar .hs-nav-item');
	expect(() =>
		hubStyles(root, input, { part, target: target.replace('PlansPage', 'AgentsPage') })
	).toThrow();
});
