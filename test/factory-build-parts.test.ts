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

it('quotes verbatim phrase output keys in prompts and rejects camelCase aliases in the judge', async () => {
	const pin = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-verbatim-outputs-'))
	).parts.find((candidate) => candidate.stepId === 'verify-pin')!;
	const outputs = [
		'validated target name',
		'resolved positive budget',
		'routing decision: normal, mock, or shared-only'
	];
	const callRow = {
		...pin.judgeRows.find((r) => r.lane === 'call')!,
		id: 'check-inputs:valid-normal',
		expectedOutputFields: outputs
	};
	const part = { ...pin, contract: { ...pin.contract, outputs }, judgeRows: [callRow] };
	const prompt = buildFactoryTaskPrompt(part);
	expect(prompt).toContain(
		`keys are EXACTLY ${JSON.stringify(outputs)} (verbatim, including spaces/punctuation; no missing or extra keys).`
	);
	const withAlias = `export async function executeVerifyPin() {
	return {
		'validated target name': 'UIPlanFactory',
		'resolved positive budget': 5,
		'routing decision: normal, mock, or shared-only': 'normal',
		validatedTargetName: 'UIPlanFactory'
	};
}`;
	const rejected = await judgeFactoryStep(part, withAlias);
	expect(rejected.verdicts[0]).toMatchObject({
		passed: false,
		reason: 'Unknown output field: validatedTargetName'
	});
	const verbatim = `export async function executeVerifyPin() {
	return {
		'validated target name': 'UIPlanFactory',
		'resolved positive budget': 5,
		'routing decision: normal, mock, or shared-only': 'normal'
	};
}`;
	const accepted = await judgeFactoryStep(part, verbatim);
	expect(accepted.verdicts[0].passed).toBe(true);
});

it('keeps --parts local even when the limit covers every step', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-all-parts-'));
	const { run, pr } = liveBuild(root, undefined, { parts: readDoorLockPlan(root).parts.length });
	const receipt = await run;
	expect(receipt.status).toBe('complete');
	expect(receipt.pr).toBeUndefined();
	expect(pr.calls).toHaveLength(0);
});

it('checks the exact exclusive outcome on call rows and still requires errors on failure rows', async () => {
	const pin = readDoorLockPlan(await approvedPlanRepo(repos.make('factory-outcome-'))).parts.find(
		(candidate) => candidate.stepId === 'verify-pin'
	)!;
	const outputs = ['approved', 'denied', 'expired'];
	const call = pin.judgeRows.find((r) => r.lane === 'call')!;
	const judgeRows = outputs.map((field, i) => ({
		...call,
		id: pin.stepId + ':call-' + field,
		scenario: (['success', 'refused-action', 'failure'] as const)[i],
		expectedOutputFields: [field]
	}));
	const failure = { ...judgeRows[2], lane: 'failure' as const, id: pin.stepId + ':failure' };
	const part = {
		...pin,
		contract: { ...pin.contract, outputs },
		judgeRows: [...judgeRows, failure]
	};
	for (const result of [
		{ approved: false, denied: false, expired: true },
		{ approved: true, denied: false, expired: true },
		{ approved: false, denied: false, expired: false },
		{ expired: true }
	]) {
		const code = 'export async function executeVerifyPin(){return ' + JSON.stringify(result) + ';}';
		const judged = await judgeFactoryStep(part, code);
		expect(judged.verdicts.map((v) => v.passed)).toEqual([
			false,
			false,
			result.approved === false && result.expired,
			false
		]);
	}
});
