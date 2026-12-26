import { afterEach, expect, it } from 'vitest';
import {
	judgeFactoryStep,
	mockStepCode
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { loadStepExport } from '../src/commands/development-tooling/factory-command/factoryBuildCode';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	liveBuild,
	readDoorLockPlan
} from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const approved = (prefix: string) => approvedPlanRepo(repos.make(prefix));
const part = (root: string, stepId: string) =>
	readDoorLockPlan(root).parts.find((candidate) => candidate.stepId === stepId)!;
const WRONG_PIN = 'export async function executeVerifyPin() { return { attemptCount: 1 }; }\n';

it('runs the written code on each row: right code passes, wrong output fails', async () => {
	const pin = part(await approved('factory-build-judge-'), 'verify-pin');
	const run = await loadStepExport(mockStepCode(pin), 'execute' + pin.name);
	if (typeof run === 'string') throw new Error(run);
	const calls: unknown[] = [];
	const deps = {
		mockStep: async (id: string, input: unknown) => {
			calls.push([id, input]);
			return { pinValid: false };
		}
	};
	await expect(run({}, deps)).rejects.toThrow('missing input');
	const inputs = Object.fromEntries(pin.contract.inputs.map((key) => [key, '1234']));
	await expect(run(inputs, deps)).resolves.toEqual({ pinValid: false });
	expect(calls).toEqual([[pin.stepId, inputs]]);
	const right = await judgeFactoryStep(pin, mockStepCode(pin));
	expect(right.verdicts.every((v) => v.passed)).toBe(true);
	const wrong = await judgeFactoryStep(pin, WRONG_PIN);
	const call = wrong.verdicts.find((v) => v.lane === 'call')!;
	expect(call.passed).toBe(false);
	expect(call.reason).toContain('pinValid');
	expect(wrong.verdicts.find((v) => v.lane === 'failure')?.passed).toBe(false);
});

it('judges failure-lane rows as refusals and feeds the sample values the build wrote', async () => {
	const pin = part(await approved('factory-build-samples-'), 'verify-pin');
	const [first] = pin.contract.inputs;
	const refused = {
		id: 'refuses-short-pin',
		lane: 'failure' as const,
		description: 'A PIN shorter than 4 digits is refused.',
		scenario: 'refused-action' as const,
		checkMode: 'contract' as const,
		inputs: pin.contract.inputs
	};
	const shortPin = { ...pin, judgeRows: [refused] };
	const lenient = await judgeFactoryStep(shortPin, mockStepCode(pin));
	expect(lenient.verdicts[0].passed).toBe(false);
	const strict = mockStepCode(pin).replace(
		'\treturn {',
		`\tif (String(input[${JSON.stringify(first)}]).length < 4) throw Object.assign(new Error('short'), { code: ${JSON.stringify(pin.contract.errors[0])} });\n\treturn {`
	);
	const samples = {
		'refuses-short-pin': {
			...Object.fromEntries(pin.contract.inputs.map((n) => [n, 'x'.repeat(8)])),
			[first]: '12'
		}
	};
	const fed = await judgeFactoryStep(shortPin, strict, { samples });
	expect(fed.verdicts[0]).toMatchObject({ passed: true, sample: samples['refuses-short-pin'] });
	const unfed = await judgeFactoryStep(shortPin, strict);
	expect(unfed.verdicts[0].passed).toBe(false);
	const callRefusal = { ...pin, judgeRows: [{ ...refused, lane: 'call' as const }] };
	const [declared] = (await judgeFactoryStep(callRefusal, strict, { samples })).verdicts;
	expect(`${declared.passed} ${declared.reason}`).toBe(
		`true Refused the row inputs with ${pin.contract.errors[0]}.`
	);
	const stop = {
		...pin,
		judgeRows: [{ ...refused, lane: 'transition' as const, scenario: 'transition' as const }]
	};
	const [stopped] = (await judgeFactoryStep(stop, strict, { samples })).verdicts;
	expect(`${stopped.passed} ${stopped.reason}`).toBe(
		`true Refused the row inputs with ${pin.contract.errors[0]}.`
	);
});

it('stops after a second failure with one tracker item and no third attempt', async () => {
	const root = await approved('factory-build-second-');
	const { run, calls, issues } = liveBuild(root, (req) =>
		req.unitId.endsWith('verify-pin') ? WRONG_PIN : undefined
	);
	const receipt = await run;
	const failed = receipt.steps.find((s) => s.stepId === 'verify-pin')!;
	expect([receipt.status, failed.status, failed.attempts]).toEqual(['failed', 'failed', 2]);
	expect(calls.filter((c) => c.unitId === failed.unitId)).toHaveLength(2);
	expect(issues.opened).toHaveLength(1);
	expect(issues.opened[0].title).toContain('verify-pin');
	expect(failed.issue?.id).toBe(issues.opened[0].id);
	expect(failed.failureSort?.handFixed).toBe(false);
	expect(receipt.steps.map((s) => s.stepId)).not.toContain('actuate-lock');
	expect(receipt.pr).toBeUndefined();
});
