import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
	FACTORY_BUILD_EFFORT,
	FACTORY_BUILD_MODEL,
	buildFactoryTaskPrompt,
	compileStepCode,
	readBuiltFactoriesCount,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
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

it('gives each step a kind-specific goal, outputs, and errors without hard-coded UI markup', async () => {
	const verify = part(await approved('factory-build-prompt-'), 'verify-pin');
	const prompt = buildFactoryTaskPrompt(verify);
	expect(prompt).toContain(`keys are EXACTLY ${JSON.stringify(verify.contract.outputs)}`);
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
	expect(receipt.factory).toBe('FactoryBuildFactory');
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
	git(unapproved, 'rm', '--quiet', 'output/build-plans/factories/DoorLock/approved.json');
	git(unapproved, 'commit', '--quiet', '-m', 'chore: drop approval');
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
			FACTORY_BUILD_MODEL,
			FACTORY_BUILD_EFFORT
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
