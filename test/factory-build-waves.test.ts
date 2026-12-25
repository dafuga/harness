import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { keptSteps } from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.kept';
import { planStepWaves } from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.waves';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	liveBuild,
	readDoorLockPlan
} from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const time = 60_000;
const out = (root: string) => join(root, 'output/built-factories/DoorLock');
const built = (receipt: { steps: { stepId: string; attempts: number }[] }) =>
	receipt.steps.filter((step) => step.attempts > 0).map((step) => step.stepId);

function changed(parts: FactoryPlannedPart[], id: string) {
	return parts.map((part) =>
		part.stepId === id
			? { ...part, contract: { ...part.contract, responsibility: 'Something new.' } }
			: part
	);
}
/** The step and everything that needs it, directly or through others. */
function behind(parts: FactoryPlannedPart[], id: string) {
	const found = new Set([id]);
	for (let size = 0; size !== found.size; ) {
		size = found.size;
		for (const part of parts)
			if (part.dependsOn.some((need) => found.has(need))) found.add(part.stepId);
	}
	return [...found].sort();
}

test('steps that need each other are refused by name', async () => {
	const { parts } = readDoorLockPlan(await approvedPlanRepo(repos.make('waves-circle-')));
	const circle = parts.map((part) => ({ ...part, dependsOn: [parts[0].stepId] }));
	expect(() => planStepWaves(circle)).toThrow(/^steps-not-ordered: cycle /);
});

test(
	'a build that stopped half way goes on where it was, without a receipt',
	async () => {
		const root = await approvedPlanRepo(repos.make('waves-stopped-'));
		const { parts } = readDoorLockPlan(root);
		const last = parts.find((part) => part.stepId === 'actuate-lock')!.unitId;
		const first = liveBuild(root, ({ unitId }) => {
			if (unitId === last) throw new Error('The model is down');
			return undefined;
		});
		await expect(first.run).rejects.toThrow('The model is down');
		expect(existsSync(join(out(root), 'receipt.json'))).toBe(false);
		const resumed = await runFactoryBuild('DoorLock', { root, mock: true, resume: true });
		expect(resumed.status).toBe('complete');
		expect(built(resumed)).toEqual(['actuate-lock']);
	},
	time
);

test(
	'a changed contract builds the step and everything behind it again',
	async () => {
		const root = await approvedPlanRepo(repos.make('waves-contract-'));
		await runFactoryBuild('DoorLock', { root, mock: true });
		const { parts } = readDoorLockPlan(root);
		const from = { root, outDir: out(root), factoryName: 'DoorLock' };
		expect((await keptSteps(from, parts)).run).toEqual([]);
		const { keep, run } = await keptSteps(from, changed(parts, 'verify-pin'));
		const again = behind(parts, 'verify-pin');
		expect(run.map(({ id }) => id).sort()).toEqual(again);
		expect(run.find(({ id }) => id === 'verify-pin')).toEqual({
			id: 'verify-pin',
			why: 'contract-changed'
		});
		expect(keep).toHaveLength(parts.length - again.length);
		expect(keep.length).toBeGreaterThan(0);
		expect(again.length).toBeGreaterThan(1);
	},
	time
);

test(
	'a committed factory is judged by the plan its receipt was committed with',
	async () => {
		const root = await approvedPlanRepo(repos.make('waves-commit-'));
		await runFactoryBuild('DoorLock', { root, mock: true });
		rmSync(join(out(root), 'progress.json'));
		const { parts } = readDoorLockPlan(root);
		const from = { root, outDir: out(root), factoryName: 'DoorLock' };
		expect((await keptSteps(from, parts)).keep).toEqual([]);
		const git = (...args: string[]) =>
			execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], {
				cwd: root
			});
		if (!existsSync(join(root, '.git'))) git('init', '-q');
		git('add', '-A', '-f', 'output');
		git('commit', '-qm', 'built');
		const code = join(out(root), 'steps/verify-pin/verify-pin.ts');
		writeFileSync(code, readFileSync(code, 'utf8') + '// a later edit\n');
		expect((await keptSteps(from, parts)).run).toEqual([]);
		const { run } = await keptSteps(from, changed(parts, 'verify-pin'));
		expect(run.map(({ id }) => id).sort()).toEqual(behind(parts, 'verify-pin'));
		rmSync(code);
		expect((await keptSteps(from, parts)).run).toEqual([
			{ id: 'verify-pin', why: 'result-missing' }
		]);
	},
	time
);

test(
	'saved code that no longer passes its rows is built again',
	async () => {
		const root = await approvedPlanRepo(repos.make('waves-broken-'));
		await runFactoryBuild('DoorLock', { root, mock: true });
		writeFileSync(
			join(out(root), 'steps/verify-pin/verify-pin.ts'),
			'export async function executeVerifyPin() { return {}; }\n'
		);
		const resumed = await runFactoryBuild('DoorLock', { root, mock: true, resume: true });
		expect(built(resumed)).toEqual(['verify-pin']);
	},
	time
);
