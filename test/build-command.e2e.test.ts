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

test('plan ui accepts an earlier board through the CLI and refuses rejected board evidence', async () => {
	await withTempDir('factory-board-', async (root) => {
		const result = await runHarness(
			[
				'plan',
				'ui',
				'Fixture',
				'--mock',
				'--json',
				'--mode',
				'create',
				'--manifest',
				'design/checkout-page.manifest.json',
				'--input',
				'earlier approved board={"approved":false}',
				'--out',
				'result'
			],
			root,
			false
		);
		const receipt = JSON.parse(await readFile(join(root, 'result', 'run-receipt.json'), 'utf8'));
		expect(receipt).toMatchObject({ mode: 'mock', paidCalls: 0, stoppedAt: 'plan-change-fit' });
		expect(
			receipt.steps.find((s: { stepId: string }) => s.stepId === 'plan-change-fit').error
		).toMatch(/not approved/i);
		expect(result.exitCode).toBe(1);
	});
}, 60000);
