import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { seedArtboard } from './support/build-plan-fixture';

/** A Tracker that knows no review, so planning never reads the real Tracker of this computer. */
async function offlineTracker(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, 'tracker'), '#!/bin/sh\necho "fixture item"\n', { mode: 0o755 });
	return { PATH: dir + ':' + process.env.PATH };
}

async function refusedPlan(root: string, kind: string, name: string, env: Record<string, string>) {
	const result = await runHarness(['plan', kind, name], root, false, env);
	expect(result.exitCode).toBe(1);
	const receipt = JSON.parse(result.stdout);
	expect(receipt).toMatchObject({
		name: 'UIPlanFactory',
		mode: 'live',
		status: 'failed',
		stoppedAt: 'load-and-capture',
		modelCalls: 0,
		paidCalls: 0,
		costUsd: 0
	});
	expect(receipt.steps.find((s: { stepId: string }) => s.stepId === 'load-and-capture')).toEqual(
		expect.objectContaining({
			status: 'failed',
			errorCode: 'INVALID_INPUT',
			error: 'approved page or module design manifest is missing'
		})
	);
}

test(
	'page planning requires its exact approved design even when a similarly named canvas exists',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedArtboard(root);
			git('add', '.');
			git('commit', '-qm', 'artboard without approval');
			const refs = git('show-ref');
			const env = await offlineTracker(root);
			await refusedPlan(root, 'page', 'ExamplePage', env);
			await refusedPlan(root, 'component', 'NewCard', env);
			expect(git('show-ref')).toBe(refs);
		}),
	30000
);
