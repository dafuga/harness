import { afterEach, expect, it } from 'vitest';
import {
	readBuiltFactoriesCount,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, liveBuild } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it('builds only the first --parts parts in wave order, as a partial run with no PR', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-parts-'));
	const { run, calls, pr } = liveBuild(root, undefined, { parts: 2 });
	const receipt = await run;
	expect(receipt.status).toBe('partial');
	expect(receipt.steps.map((step) => step.stepId)).toEqual(receipt.waves.flat().slice(0, 2));
	expect(calls).toHaveLength(2);
	expect(receipt.pr).toBeUndefined();
	expect(pr.calls).toHaveLength(0);
	expect(readBuiltFactoriesCount(root)).toBe(0);
	await expect(runFactoryBuild('DoorLock', { root, mock: true, parts: 0 })).rejects.toThrow(
		'--parts'
	);
});
