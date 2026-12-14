import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';
import { digest, resolveOwner } from '../src/commands/development-tooling/factory-command/uiWiringRegistry';

const REPO_ROOT = resolve(import.meta.dirname, '..');

function makeTempGitRepo() {
	const dir = mkdtempSync(join(tmpdir(), 'ui-wiring-proof-'));
	const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
	git('init');
	git('config', 'user.email', 'test@example.com');
	git('config', 'user.name', 'Test');
	return { dir, git };
}

describe('readWiring diagnostics', () => {
	test('names stale binding prop, factory.step, and expected vs actual hashes instead of swallowing error', () => {
		const { dir, git } = makeTempGitRepo();
		try {
			// Copy real ReadQuota definition + step into temp repo so resolveOwner succeeds and detects stale hash
			cpSync(join(REPO_ROOT, 'designs/factories/ReadQuota'), join(dir, 'designs/factories/ReadQuota'), { recursive: true });
			cpSync(join(REPO_ROOT, 'output/built-factories/ReadQuota'), join(dir, 'output/built-factories/ReadQuota'), { recursive: true });
			const planObj = {
				name: 'HubSettingsPage',
				uiWiring: {
					version: 1,
					target: 'HubSettingsPage',
					kind: 'page',
					model: 'muse-ember-1.1',
					inventory: [{ kind: 'field', selector: '#quota', label: 'Quota' }],
					bindings: [
						{
							kind: 'field',
							selector: '#quota',
							label: 'Quota',
							component: 'packages/reports/src/built/pages/HubSettingsPage.svelte',
							prop: 'quota',
							factory: 'ReadQuota',
							step: 'read-quota',
							port: 'quota',
							apiRequest: 'GET /api/status/quota',
							module: 'output/built-factories/ReadQuota/steps/read-quota/read-quota.ts',
							moduleSha256: 'a'.repeat(64),
							definitionSha256: 'b'.repeat(64)
						}
					],
					components: [
						{
							component: 'packages/reports/src/built/pages/HubSettingsPage.svelte',
							fields: ['quota -> ReadQuota.read-quota'],
							actions: [],
							missingFactories: []
						}
					],
					states: [
						{ name: 'populated', when: 'quota loaded', shows: 'quota row' },
						...['loading', 'empty', 'error', 'disabled', 'offline', 'pending approval'].map(
							(name) => ({ name, notApplicable: 'test fixture' })
						)
					],
					issues: []
				}
			};
			const planText = JSON.stringify(planObj, null, 2) + '\n';
			mkdirSync(join(dir, 'output/build-plans/HubSettingsPage'), { recursive: true });
			writeFileSync(join(dir, 'output/build-plans/HubSettingsPage/plan.json'), planText, 'utf8');
			git('add', '.');
			git('commit', '-m', 'init');
			const commit = git('rev-parse', 'HEAD');

			expect(() =>
				readWiring(dir, {
					buildName: 'HubSettingsPage',
					planCommit: commit,
					planPath: 'output/build-plans/HubSettingsPage/plan.json',
					planSha256: digest(planText),
					approvedPlan: planObj
				})
			).toThrow(/stale binding "quota" \(ReadQuota\.read-quota\)/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('names planSha256 mismatch when input planSha256 differs from committed plan', () => {
		const { dir, git } = makeTempGitRepo();
		try {
			mkdirSync(join(dir, 'output/build-plans/HubSettingsPage'), { recursive: true });
			writeFileSync(join(dir, 'output/build-plans/HubSettingsPage/plan.json'), '{"name":"HubSettingsPage"}\n', 'utf8');
			git('add', '.');
			git('commit', '-m', 'init');
			const commit = git('rev-parse', 'HEAD');

			expect(() =>
				readWiring(dir, {
					buildName: 'HubSettingsPage',
					planCommit: commit,
					planPath: 'output/build-plans/HubSettingsPage/plan.json',
					planSha256: '0'.repeat(64)
				})
			).toThrow(/planSha256 mismatch for "output\/build-plans\/HubSettingsPage\/plan\.json"/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('resolves field route.route-param bindings to module route-param', () => {
		expect(
			resolveOwner('/tmp', { kind: 'field', factory: 'route', step: 'route-param', port: 'projectId' })
		).toEqual({ module: 'route-param', moduleSha256: null, definitionSha256: null });
	});
});
