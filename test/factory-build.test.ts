import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { factoryAiModelConfig } from '../src/configs/agents-providers/factoryAiModelConfig';
import {
	buildFactoryTaskPrompt,
	compileStepCode,
	judgeFactoryStep,
	mockStepCode,
	readBuiltFactoriesCount,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { createTrackerIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { DOOR_LOCK_PLAN } from './support/factories/factoryPlanRepo';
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

it('gives each step a kind-specific goal, outputs, and errors without hard-coded UI markup', async () => {
	const prompt = buildFactoryTaskPrompt(
		part(await approved('factory-build-prompt-'), 'verify-pin')
	);
	expect(prompt).toContain('pinValid');
	expect(prompt).toContain('INVALID_PIN');
	expect(prompt).toContain('executeVerifyPin');
	expect(prompt.toLowerCase()).not.toContain('markup');
	expect(prompt).toContain('samples');
	const pin = part(await approved('factory-build-doc-'), 'verify-pin');
	const reader = { ...pin, contract: { ...pin.contract, inputs: ['factory.json'] } };
	const shaped = buildFactoryTaskPrompt(reader);
	expect(shaped).toContain('factory.json has this shape');
	expect(shaped).toMatch(/"states":\{"initial":"[^"]+","terminal":\[[^\]]+\],"nodes":\[\{"id"/);
	expect(shaped).toMatch(/"kind":"ai","ai":\{"model":"[^"]+","effort":/);
	expect(shaped).toContain('never copy its names or steps');
});

it('builds the approved plan in dependency order with --mock and 0 paid calls', async () => {
	const root = await approved('factory-build-order-');
	expect(readBuiltFactoriesCount(root)).toBe(0);
	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect(receipt.status).toBe('complete');
	expect(receipt.waves[0]).toEqual(['read-sensor']);
	expect(receipt.waves.at(-1)).toEqual(['actuate-lock']);
	const wave = (id: string) => receipt.waves.findIndex((ids) => ids.includes(id));
	expect(wave('decide-unlock')).toBeGreaterThan(wave('verify-pin'));
	expect(receipt.modelCalls).toHaveLength(5);
	expect(receipt.modelCalls.every((call) => call.paid === false)).toBe(true);
	expect([receipt.paidCalls, receipt.costUsd]).toEqual([0, 0]);
	expect(readBuiltFactoriesCount(root)).toBe(1);
	for (const step of receipt.steps) expect(step.workload.gated).toBe(false);
});

it('refuses changed rows, a missing plan and an unapproved plan, and never re-plans', async () => {
	const changed = await approved('factory-build-changed-');
	const plan = readDoorLockPlan(changed);
	plan.parts[0].judgeRows[0].expectedOutputFields = ['boltState'];
	writeFileSync(join(changed, DOOR_LOCK_PLAN), JSON.stringify(plan, null, '\t'));
	await expect(runFactoryBuild('DoorLock', { root: changed, mock: true })).rejects.toThrow(
		/changed-since-approval/
	);

	const missing = await approved('factory-build-missing-');
	rmSync(join(missing, DOOR_LOCK_PLAN));
	await expect(runFactoryBuild('DoorLock', { root: missing, mock: true })).rejects.toThrow(
		/no-plan/
	);
	expect(existsSync(join(missing, DOOR_LOCK_PLAN))).toBe(false);

	const unapproved = await approved('factory-build-unapproved-');
	rmSync(join(unapproved, 'output/build-plans/factories/DoorLock/approved.json'));
	await expect(runFactoryBuild('DoorLock', { root: unapproved, mock: true })).rejects.toThrow(
		/not-approved/
	);
});

it('asks Sonnet 5.5 high for each part and accepts compiling code', async () => {
	const root = await approved('factory-build-sonnet-');
	const { run, calls } = liveBuild(root);
	const receipt = await run;
	expect(receipt.status).toBe('complete');
	expect(calls).toHaveLength(5);
	for (const call of calls) {
		expect([call.role, call.model, call.effort]).toEqual([
			'code',
			factoryAiModelConfig.model,
			factoryAiModelConfig.effort
		]);
	}
	expect(receipt.paidCalls).toBe(5);
	for (const step of receipt.steps) {
		const rows = readDoorLockPlan(root).parts.find((p) => p.stepId === step.stepId)!.judgeRows;
		const written = JSON.parse(readFileSync(step.samplesPath, 'utf8'));
		expect(Object.keys(written).sort()).toEqual(rows.map((row) => row.id).sort());
		for (const verdict of step.verdicts) expect(verdict.sample).toEqual(written[verdict.rowId]);
		const planned = readDoorLockPlan(root).parts.find((p) => p.stepId === step.stepId)!;
		const replays = rows.filter((row) => row.lane === 'ai-replay' && row.scenario === 'success');
		for (const row of replays) {
			const reply = written[row.id].$model?.reply;
			expect(Object.keys(reply ?? {}).sort(), row.id).toEqual(
				[...(row.expectedOutputFields ?? planned.contract.outputs)].sort()
			);
		}
	}
	const ai = receipt.steps.filter((step) => step.lanes.includes('ai-replay'));
	expect(ai.length).toBeGreaterThan(0);
});

it('counts a syntax error or a reply without code as a failed attempt, never fixture code', async () => {
	expect(compileStepCode('export function (').ok).toBe(false);
	expect(compileStepCode('export const ok: number = 1;\n').ok).toBe(true);
	const root = await approved('factory-build-nocode-');
	const { run } = liveBuild(root, (req) => (req.unitId.endsWith('read-sensor') ? '' : undefined));
	const step = (await run).steps.find((s) => s.stepId === 'read-sensor')!;
	expect([step.status, step.attempts]).toEqual(['failed', 2]);
	expect(step.verdicts[0].reason).toMatch(/no-code/);
	expect(readFileSync(step.modulePath, 'utf8')).toBe('');
});

it('retries once: a syntax error fixed on retry passes with the retry code', async () => {
	const root = await approved('factory-build-retry-');
	const { run, calls } = liveBuild(root, (req, attempt) =>
		req.unitId.endsWith('verify-pin') && attempt === 1 ? 'export function (' : undefined
	);
	const receipt = await run;
	const step = receipt.steps.find((s) => s.stepId === 'verify-pin')!;
	expect([receipt.status, step.status, step.attempts]).toEqual(['complete', 'passed', 2]);
	expect(calls.filter((c) => c.unitId === step.unitId).map((c) => c.role)).toEqual([
		'code',
		'retry'
	]);
	expect(readFileSync(step.modulePath, 'utf8')).not.toContain('export function (');
});

it('runs the written code on each row: right code passes, wrong output fails', async () => {
	const pin = part(await approved('factory-build-judge-'), 'verify-pin');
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

it('notes the already-open tracker item for a repeat failure instead of stopping the build', async () => {
	const calls: string[][] = [];
	const duplicate = Object.assign(new Error('Command failed: tracker add'), {
		stderr:
			'tracker: not done - a similar item is already open:\n  [djre64] Factory DesignFactory part draw-factory failed twice: Row  (open, agent harness)\n'
	});
	const opener = createTrackerIssueOpener(async (args) => {
		calls.push(args);
		if (args[0] === 'add') throw duplicate;
		return { stdout: '' };
	});
	const issue = await opener.open('Factory DesignFactory part draw-factory failed twice', 'Row x');
	expect(issue.id).toBe('djre64');
	expect(calls.at(-1)).toEqual([
		'note',
		'djre64',
		'Factory DesignFactory part draw-factory failed twice: Row x'
	]);
	expect(opener.opened).toEqual([issue]);
});

it('never notes a failure on an open tracker item for a different part', async () => {
	const calls: string[][] = [];
	const unrelated = Object.assign(new Error('Command failed: tracker add'), {
		stderr:
			'tracker: not done - a similar item is already open:\n  [b2pvbx] Factory DesignFactory part draw-factory failed twice: Row  (open, agent harness)\n'
	});
	const opener = createTrackerIssueOpener(async (args) => {
		calls.push(args);
		if (args[0] === 'add') throw unrelated;
		return { stdout: '' };
	});
	const issue = await opener.open('Factory DesignFactory part read-brief failed twice', 'Row y');
	expect(calls.map((c) => c[0])).toEqual(['add']);
	expect(issue.id).toBe('not-filed');
	expect(issue.text).toContain('Row y');
	expect(issue.text).toContain('b2pvbx');
	expect(opener.opened).toEqual([issue]);
});

it('reads the new tracker item id from its tag, not a six-letter word in the title', async () => {
	const opener = createTrackerIssueOpener(async () => ({
		stdout: 'added: [k3j9x2] Factory DesignFactory part fix-factory failed twice: Row x\n'
	}));
	const issue = await opener.open('Factory DesignFactory part fix-factory failed twice', 'Row x');
	expect(issue.id).toBe('k3j9x2');
});
