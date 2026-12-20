import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';

test('run-factory --prepare-ui-branch stays offline in mock mode', () =>
	withTempRepo(async ({ root, git }) => {
		await writeFile(join(root, 'spec.json'), JSON.stringify({ name: 'UIBuildFactory', steps: [] }));
		const result = await runHarness(
			[
				'build',
				'run-factory',
				'UIBuildFactory',
				'--prepare-ui-branch',
				'--plan',
				'spec.json',
				'--input',
				'planCommit=invalid',
				'--mock',
				'--out',
				'result',
				'--json'
			],
			root,
			false,
			{ HARNESS_LEGACY_COMMANDS: '1' }
		);
		expect(result.exitCode).toBe(0);
		expect(JSON.parse(result.stdout)).toMatchObject({
			mode: 'mock',
			status: 'passed',
			paidCalls: 0
		});
		expect(git('branch', '--list', 'build/*')).toBe('');
	}));

test.each([
	['unrelated-item', 'write-initial-receipt', 'tracker-item does not match'],
	['UI-1042', 'prepare-targets-and-judge', 'Plan digest mismatch']
])('fresh component checks pins (%s)', async (reply, stop, error) => {
	await withTempRepo(async ({ root, git }) => {
		await writeFile(join(root, 'plan.json'), '{}');
		git('add', 'plan.json');
		git('commit', '-qm', 'source');
		const planCommit = git('rev-parse', 'HEAD');
		const planSha256 = '0'.repeat(64);
		const pins = { planPath: 'plan.json', planCommit, planSha256, approvedPlan: {} };
		await writeFile(join(root, 'pins.json'), JSON.stringify(pins));
		await writeFile(join(root, 'tracker'), '#!/bin/sh\necho ' + reply + '\n', { mode: 0o755 });
		const args = ['build', 'component', 'ListRow', '--parts', 'ListRow', '--item', 'UI-1042'];
		const result = await runHarness(
			[...args, '--inputs', 'pins.json', '--no-publish', '--json', '--out', 'result'],
			root,
			false,
			{ PATH: root + ':' + process.env.PATH, HARNESS_BUILD_MOCK: '0' }
		);
		expect(result.exitCode).toBe(1);
		const run = JSON.parse(await readFile(join(root, 'result', 'run-receipt.json'), 'utf8'));
		expect(run.stoppedAt).toBe(stop);
		expect(run.steps).toContainEqual(
			expect.objectContaining({ stepId: stop, error: expect.stringContaining(error) })
		);
		expect(run).toMatchObject({ status: 'failed', modelCalls: 0, paidCalls: 0 });
		expect(git('branch', '--list', 'build/UI-1042')).toBe('');
	});
});
