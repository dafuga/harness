import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, test } from 'vitest';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

test('records the generated step bytes on first build and verified reuse', async () => {
	const root = await approvedPlanRepo(repos.make('step-digest-'));
	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect(receipt.status).toBe('complete');
	expect(receipt.steps.length).toBeGreaterThan(0);
	const resumed = await runFactoryBuild('DoorLock', { root, mock: true, resume: true });
	expect(resumed.steps).toHaveLength(receipt.steps.length);
	expect(resumed.steps.every((step) => step.attempts === 0)).toBe(true);
	for (const step of [...receipt.steps, ...resumed.steps]) {
		expect(step.codeSha256).toBe(
			createHash('sha256').update(readFileSync(step.modulePath)).digest('hex')
		);
	}
});
