import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempDir, withTempRepo } from './support/temporary';

test.each([
	['design', 'UIDesignFactory'],
	['plan', 'UIPlanFactory'],
	['build', 'UIBuildFactory']
])(
	'%s ui executes the built factory through the public CLI',
	async (verb, name) => {
		await withTempDir('factory-command-', async (root) => {
			const env = { HARNESS_LEGACY_COMMANDS: '1', HARNESS_LEGACY_DESIGN_FACTORY: '1' };
			const args = [
				verb,
				'ui',
				'Fixture',
				'--mock',
				'--json',
				...(verb === 'plan' ? [] : ['--goal', 'Exercise command dispatch']),
				'--item',
				'testitem',
				'--out',
				'result'
			];
			if (verb === 'design') await checkBuildPin(root, env);
			const result = await runHarness(args, root, false, env);
			const receipt = JSON.parse(await readFile(join(root, 'result', 'run-receipt.json'), 'utf8'));
			expect(receipt).toMatchObject({ name, mode: 'mock', paidCalls: 0, costUsd: 0 });
			expect(receipt.steps[0].status).toBe('passed');
			expect(result.exitCode).toBe(receipt.status === 'passed' ? 0 : 1);
			expect(JSON.parse(result.stdout)).toMatchObject(receipt);
			if (verb === 'build') {
				const status = JSON.parse(
					(await runHarness(['build', 'status', 'testitem', '--mock'], root)).stdout
				);
				expect(status).toMatchObject(receipt);
				const cache = join(
					root,
					'.cache',
					'harness',
					'factory-builds',
					'mock',
					'testitem',
					'receipt.json'
				);
				await writeFile(cache, JSON.stringify({ ...receipt, status: 'smoke' }));
				const smoke = await runHarness(['build', 'status', 'testitem', '--mock'], root, false);
				expect(smoke.exitCode).not.toBe(0);
				expect(smoke.stderr).toContain('Smoke report is not a build receipt');
			}
		});
	},
	60000
);

test('design factory rejects the old CLI flag before drawing', async () => {
	await withTempDir('factory-command-', async (root) => {
		const result = await runHarness(
			['design', 'factory', 'Demo', '--legacy', '--mock'],
			root,
			false
		);
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr).toMatch(/unknown option.*legacy/i);
	});
}, 30000);

test(
	'dry run uses the committed registry and lists ambiguous component names',
	() =>
		withTempRepo(async ({ root, git }) => {
			const registry = join(root, 'specification/units');
			await mkdir(registry, { recursive: true });
			const template = await cardManifest();
			for (const id of ['reports.component.first', 'reports.component.second']) {
				const manifest = { ...template, id, title: 'Shared card' };
				await writeFile(join(registry, id + '.json'), JSON.stringify(manifest));
			}
			git('add', 'specification');
			git('commit', '-qm', 'registry fixture');
			await writeFile(join(registry, 'reports.component.second.json'), 'invalid working copy');
			const args = ['build', 'component', 'Shared card', '--goal', 'Inspect cards', '--dry-run'];
			const ambiguous = await runHarness(args, root, false);
			expect(ambiguous.stderr).toMatch(
				/Ambiguous component name.*reports.component.first.*reports.component.second/
			);
			args[2] = 'reports.component.first';
			const existing = JSON.parse((await runHarness(args, root)).stdout);
			expect(existing.inventory).toMatchObject({
				baseCommit: git('rev-parse', 'HEAD'),
				operation: 'change',
				target: { id: args[2] }
			});
			args[2] = 'New component';
			expect(JSON.parse((await runHarness(args, root)).stdout).inventory.operation).toBe('create');
			expect(git('for-each-ref', '--format=%(refname)', 'refs/heads/build')).toBe('');
		}),
	30_000
);

test(
	'build judge replays saved code without starting a build',
	() =>
		withTempDir('replay-cli-', async (root) => {
			const plan = {
				name: 'Example',
				parts: [
					{
						name: 'Check',
						stepId: 'check',
						unitId: 'check',
						unitKind: 'function',
						designRowsCovered: [],
						contract: { inputs: [], outputs: ['ready'], errors: [] },
						judgeRows: [{ id: 'ready', lane: 'unit', scenario: 'success', checkMode: 'contract' }]
					}
				]
			};
			await writeFile(join(root, 'plan.json'), JSON.stringify(plan));
			const dir = join(root, 'built', 'steps', 'check');
			await mkdir(dir, { recursive: true });
			const file = join(dir, 'check.ts');
			const args = ['build', 'judge', 'Example', '--out', 'built', '--plan', 'plan.json', '--json'];
			const env = { HARNESS_LEGACY_COMMANDS: '1' };
			await writeFile(file, 'export async function executeCheck(){return {ready:true}}');
			const result = await runHarness(args, root, false, env);
			expect(result.exitCode).toBe(0);
			expect(JSON.parse(result.stdout)).toMatchObject({
				passed: true,
				parts: [{ stepId: 'check', passed: true }]
			});
			await writeFile(file, 'export function (');
			const failed = await runHarness(args, root, false, env);
			expect(failed.exitCode).toBe(1);
			expect(JSON.parse(failed.stdout)).toMatchObject({ passed: false });
		}),
	30000
);

async function cardManifest() {
	return JSON.parse(
		await readFile(
			new URL(
				'../specification/units/reports.component.explorer-ui-explorer-kit-card.json',
				import.meta.url
			),
			'utf8'
		)
	);
}

async function checkBuildPin(root: string, env: Record<string, string>) {
	const dir = join(root, '.cache/harness/hub-design');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'home.json'),
		JSON.stringify({
			revision: 'a'.repeat(40),
			tokens: ':root{}',
			css: 'body{}',
			frame: 'account-btn sidebar tabbar chief-btn fb-trigger <!-- COMPONENT -->'
		})
	);
	const stale = await runHarness(
		[
			'design',
			'component',
			'HubQuotaRing',
			'--hub-build',
			'b'.repeat(40),
			'--item',
			'testitem',
			'--mock',
			'--no-publish',
			'--out',
			'stale'
		],
		root,
		false,
		env
	);
	expect(stale.exitCode).not.toBe(0);
	expect(stale.stdout + stale.stderr).toContain('does not match the requested build');
}

test('fresh component reaches initial receipt and still rejects an unrelated tracker item', async () => {
	await withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-qm', 'source');
		await writeFile(join(root, 'tracker'), '#!/bin/sh\necho unrelated-item\n', { mode: 0o755 });
		const result = await runHarness(
			[
				'build',
				'component',
				'ListRow',
				'--parts',
				'ListRow',
				'--item',
				'UI-1042',
				'--no-publish',
				'--json',
				'--out',
				'result'
			],
			root,
			false,
			{ PATH: root + ':' + process.env.PATH, HARNESS_BUILD_MOCK: '0' }
		);
		expect(result.exitCode).toBe(1);
		const run = JSON.parse(await readFile(join(root, 'result', 'run-receipt.json'), 'utf8'));
		expect(run.stoppedAt).toBe('write-initial-receipt');
		expect(run).toMatchObject({ status: 'failed', modelCalls: 0, paidCalls: 0 });
		expect(git('branch', '--list', 'build/UI-1042')).toBe('');
	});
});
