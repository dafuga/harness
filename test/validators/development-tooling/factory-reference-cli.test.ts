import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from '../../support/cli';
import { withTempDir } from '../../support/temporary';

function writeJson(root: string, rel: string, value: unknown): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, JSON.stringify(value, null, 2));
}

test('plan and build factories declare FactoryReferenceCheckFactory and enforce it via runFactory', () => {
	for (const name of [
		'UIPlanFactory',
		'PlanFactory',
		'FactoryPlanFactory',
		'UIBuildFactory',
		'BuildFactory',
		'FactoryBuildFactory'
	]) {
		const spec = JSON.parse(readFileSync(join('designs/factories', name, 'factory.json'), 'utf8'));
		const refs = spec.steps.filter(
			(s: { kind?: string; callFactory?: { factory?: string } }) =>
				s.kind === 'call-factory' && s.callFactory?.factory === 'FactoryReferenceCheckFactory'
		);
		expect(
			refs.length,
			`${name} should declare FactoryReferenceCheckFactory`
		).toBeGreaterThanOrEqual(name.includes('Build') ? 2 : 1);
	}
});

test(
	'harness plan ui and build ui fail through their own FactoryReferenceCheckFactory steps',
	() =>
		withTempDir('factory-ref-cli-', async (root) => {
			writeJson(root, 'designs/pages/DemoPage.json', {
				name: 'DemoPage',
				factoriesUsed: { shared: ['DoesNotExistFactory'] }
			});
			const planRun = await runHarness(
				['plan', 'ui', 'DemoPage', '--mock', '--item', 't1'],
				root,
				false
			);
			expect(planRun.exitCode).not.toBe(0);
			expect(planRun.stderr + planRun.stdout).toContain('DoesNotExistFactory');
			const buildRun = await runHarness(
				['build', 'ui', 'DemoPage', '--mock', '--item', 't1'],
				root,
				false
			);
			expect(buildRun.exitCode).not.toBe(0);
			expect(buildRun.stderr + buildRun.stdout).toContain('DoesNotExistFactory');
		}),
	60_000
);
