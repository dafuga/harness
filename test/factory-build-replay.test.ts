import { readFileSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { replayJudgeBuiltFactory } from '../src/commands/development-tooling/factory-command/factoryBuildReplayJudge';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

test('replays written samples and reports broken code without regenerating any files', async () => {
	const root = await approvedPlanRepo(repos.make('replay-'));
	const outDir = 'built';
	const build = await runFactoryBuild('DoorLock', { root, mock: true, outDir });
	const files = build.steps.flatMap((s) => [s.modulePath, s.judgeRowsPath, s.samplesPath]);
	const snapshot = () => files.map((path) => readFileSync(path, 'utf8'));
	const before = snapshot();
	// No step has judge cases yet, so a replay says so instead of passing on shape alone.
	const result = await replayJudgeBuiltFactory('DoorLock', { root, outDir });
	expect(result.status).toBe('no-expected-values');
	expect(result.counts).toEqual({
		passed: 0,
		failed: 0,
		noExpectedValues: build.steps.length,
		requestsNotChecked: 0
	});
	expect(result.passed).toBe(false);
	for (const part of result.parts) expect(part.verdicts.every((row) => row.passed)).toBe(true);
	expect(result.parts).toHaveLength(build.steps.length);
	expect(snapshot()).toEqual(before);
	const step = build.steps[0];
	const broken = 'export function (';
	writeFileSync(step.modulePath, broken);
	const replay = await replayJudgeBuiltFactory('DoorLock', { root, outDir });
	expect(replay.passed).toBe(false);
	expect(replay.parts.find((part) => part.stepId === step.stepId)?.passed).toBe(false);
	expect(readFileSync(step.modulePath, 'utf8')).toBe(broken);
	const outside = join(root, 'outside.ts');
	writeFileSync(outside, broken);
	unlinkSync(step.modulePath);
	symlinkSync(outside, step.modulePath);
	await expect(replayJudgeBuiltFactory('DoorLock', { root, outDir })).rejects.toThrow(
		'outside the replay folder'
	);
});

test('rejects empty, mismatched, duplicate and escaping plan entries before loading code', async () => {
	const root = await approvedPlanRepo(repos.make('replay-reject-'));
	const plan = readDoorLockPlan(root);
	const first = plan.parts[0];
	const planPath = join(root, 'test.json');
	for (const changes of [
		{ parts: [] },
		{ name: 'Wrong' },
		{ parts: [first, first] },
		{ parts: [{ ...first, stepId: '../other' }] },
		{ parts: [{ ...first, judgeRows: [] }] }
	]) {
		writeFileSync(planPath, JSON.stringify({ ...plan, ...changes }));
		await expect(replayJudgeBuiltFactory('DoorLock', { root, planPath })).rejects.toThrow(
			/Invalid factory replay plan/
		);
	}
});
