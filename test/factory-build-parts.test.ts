import { afterEach, expect, it } from 'vitest';
import {
	buildFactoryTaskPrompt,
	judgeFactoryStep,
	readBuiltFactoriesCount,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	liveBuild,
	readDoorLockPlan
} from './support/factories/factoryBuildRepo';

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

it('judges success rows with the real shared factory-spec-schema, never an invented one', async () => {
	const pin = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-shared-input-'))
	).parts.find((candidate) => candidate.stepId === 'verify-pin')!;
	const inputs = [...pin.contract.inputs, 'factory-spec-schema'];
	const part = { ...pin, contract: { ...pin.contract, inputs } };
	const outputs = pin.contract.outputs.map((f) => `${JSON.stringify(f)}: 'x'`).join(', ');
	const code = `export async function executeVerifyPin(input) {
	for (const name of ${JSON.stringify(pin.contract.inputs)}) if (input[name] === undefined) throw Object.assign(new Error('missing'), { code: 'E_COMMIT_FAILED' });
	if (!input['factory-spec-schema']?.properties?.steps) throw new Error('not the factory spec schema');
	return { ${outputs} };
}`;
	const invented = { type: 'object', properties: { name: { type: 'string' } } };
	const base = Object.fromEntries(pin.contract.inputs.map((name) => [name, `${name}-v`]));
	const ids = part.judgeRows.filter((r) => r.lane !== 'failure' && r.scenario === 'success');
	expect(ids.length).toBeGreaterThan(0);
	const samples = Object.fromEntries(
		ids.map((r) => [r.id, { ...base, 'factory-spec-schema': invented }])
	);
	const judged = await judgeFactoryStep(part, code, { samples });
	for (const row of ids) {
		expect(judged.verdicts.find((v) => v.rowId === row.id)).toMatchObject({ passed: true });
	}
	expect(buildFactoryTaskPrompt(part)).toContain(
		'factory-spec-schema is supplied by the factory runner'
	);
});
