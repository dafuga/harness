import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { FactoryLessons } from '../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryLessons';
import { FactoryOptimizationLedger } from '../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryOptimizationLedger';
import { OptimizeCommand } from '../../../src/commands/development-tooling/OptimizeCommand';
import type { FactoryTrialRequest } from '../../../src/commands/development-tooling/optimize-command/factoryOptimizePass.types';
import { createMockTrialCaller } from '../../../src/commands/development-tooling/optimize-command/mockFactoryTrialCaller';
import { readFactoryOptimizeStatus } from '../../../src/commands/development-tooling/optimize-command/readFactoryOptimizeStatus';
import { runFactoryOptimizePass } from '../../../src/commands/development-tooling/optimize-command/runFactoryOptimizePass';
import { createFakePrRunner } from '../../../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { factoryRepos, git } from '../../support/factories/factoryDesignRepo';
import {
	breakDecideCode,
	DECIDE,
	DOOR_LOCK_DESIGN,
	optimizeRepo,
	sonnetHigh
} from '../../support/factories/factoryOptimizeRepo';

const sonnetMedium = { model: 'claude-sonnet-5-5', effort: 'medium' };
const haikuMax = { model: 'claude-haiku-5-5', effort: 'max' };

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const ready = (runs = 3) => optimizeRepo(repos.make('optimize-pass-'), runs);
const ledgerOf = (dir: string) => new FactoryOptimizationLedger(dir, 'DoorLock');
const read = (dir: string, file: string) => readFile(join(dir, file), 'utf8');

test('runs three trials of the step on the next cheaper model, with no paid call', async () => {
	const dir = await ready();
	const seen: FactoryTrialRequest[] = [];
	const report = await runFactoryOptimizePass('DoorLock', {
		root: dir,
		trialCaller: async (request) => {
			seen.push(request);
			return { model: request.model, costUsd: 0.02, durationMs: 2000, paid: false };
		}
	});
	expect(report.pick).toMatchObject({ stepId: DECIDE, from: sonnetHigh, to: sonnetMedium });
	expect(
		seen.map((request) => [request.stepId, request.model, request.effort, request.trial])
	).toEqual([
		[DECIDE, 'claude-sonnet-5-5', 'medium', 1],
		[DECIDE, 'claude-sonnet-5-5', 'medium', 2],
		[DECIDE, 'claude-sonnet-5-5', 'medium', 3]
	]);
	expect(report.trials).toHaveLength(3);
	expect(report.trials.every((trial) => trial.passed && trial.costUsd === 0.02)).toBe(true);
	expect(report.after).toEqual({ runs: 3, passRate: 1, avgCostUsd: 0.02, avgDurationMs: 2000 });
	expect(report.paidCalls).toBe(0);
}, 60_000);

test('a failing row fails the trial and the change is reverted', async () => {
	const dir = await ready();
	breakDecideCode(dir);
	const report = await runFactoryOptimizePass('DoorLock', { root: dir });
	expect(report.trials).toHaveLength(3);
	expect(report.trials.every((trial) => !trial.passed && trial.failedRows.length > 0)).toBe(true);
	expect(report.verdict).toMatchObject({ keep: false });
	expect(report.verdict?.reason).toContain('judge rows failed');
}, 60_000);

test('refuses --live in v1 and writes nothing', async () => {
	const dir = await ready();
	const command = new OptimizeCommand();
	await expect(command.run('DoorLock', { root: dir, pass: true, live: true })).rejects.toThrow(
		'live-refused'
	);
	expect(await ledgerOf(dir).read()).toEqual([]);
}, 60_000);

test('keeps a cheaper model: one ledger and one lesson line, and prints the one PR it would open', async () => {
	const dir = await ready();
	const design = await read(dir, DOOR_LOCK_DESIGN);
	const pr = createFakePrRunner('https://github.com/example/harness/pull/2');
	const report = await runFactoryOptimizePass('DoorLock', { root: dir, prRunner: pr });
	expect(report.verdict?.keep).toBe(true);
	expect(await ledgerOf(dir).read()).toMatchObject([
		{ stepId: DECIDE, from: sonnetHigh, to: sonnetMedium, decision: 'kept', mode: 'mock' }
	]);
	const lessons = await new FactoryLessons(dir).read();
	expect(lessons.match(/^- /gm)).toHaveLength(1);
	expect(lessons).toContain(
		`DoorLock ${DECIDE}: claude-sonnet-5-5 high -> claude-sonnet-5-5 medium kept (mock)`
	);
	expect(report.pr).toMatchObject({
		opened: false,
		branch: `optimize/DoorLock-${DECIDE}`,
		files: [DOOR_LOCK_DESIGN]
	});
	expect(pr.calls).toEqual([]);
	expect(await read(dir, DOOR_LOCK_DESIGN)).toBe(design);
}, 60_000);

test('reverts a change that saves too little and changes no project files', async () => {
	const dir = await ready();
	const before = git(dir, 'status', '--porcelain', '--untracked-files=all');
	const design = await read(dir, DOOR_LOCK_DESIGN);
	const figures = { 'claude-sonnet-5-5 medium': { costRatio: 0.95, timeRatio: 0.95 } };
	const metrics = (await readFactoryOptimizeStatus(dir, 'DoorLock')).rows.find(
		(row) => row.stepId === DECIDE
	)!.metrics;
	const report = await runFactoryOptimizePass('DoorLock', {
		root: dir,
		trialCaller: createMockTrialCaller(metrics, figures)
	});
	expect(report.verdict?.reason).toContain('saving too small');
	expect(report.entry?.decision).toBe('reverted');
	expect(report.pr).toBeUndefined();
	expect(await read(dir, DOOR_LOCK_DESIGN)).toBe(design);
	const changed = git(dir, 'status', '--porcelain', '--untracked-files=all')
		.split('\n')
		.filter((line) => !before.includes(line));
	expect(changed.map((line) => line.slice(3))).toEqual([
		'designs/factories/DoorLock/optimize/ledger.jsonl',
		'designs/factories/LESSONS.md'
	]);
	expect(git(dir, 'branch', '--list', 'optimize/*')).toBe('');
}, 60_000);

test('history only grows: a second pass appends and tries the next rung', async () => {
	const dir = await ready();
	await runFactoryOptimizePass('DoorLock', { root: dir });
	const ledger = await read(dir, 'designs/factories/DoorLock/optimize/ledger.jsonl');
	const lessons = await read(dir, 'designs/factories/LESSONS.md');
	const second = await runFactoryOptimizePass('DoorLock', { root: dir });
	expect(second.pick?.to).toEqual(haikuMax);
	expect(
		(await read(dir, 'designs/factories/DoorLock/optimize/ledger.jsonl')).startsWith(ledger)
	).toBe(true);
	expect((await read(dir, 'designs/factories/LESSONS.md')).startsWith(lessons)).toBe(true);
	expect(await ledgerOf(dir).read()).toHaveLength(2);
}, 60_000);

test('prints mock figures and the PR it would open; says when nothing needs optimizing', async () => {
	const dir = await ready();
	const text = await new OptimizeCommand().run('DoorLock', { root: dir, pass: true, mock: true });
	expect(text).toContain('MOCK: trial cost and time come from fixture figures, not measured runs.');
	expect(text).toMatch(/Trial 1: passed, \$0\.\d{4}, \d+\.\ds/);
	expect(text).toContain(`Kept claude-sonnet-5-5 medium for ${DECIDE}`);
	expect(text).toContain(`Would open PR (mock, none opened): optimize/DoorLock-${DECIDE}`);
	const idle = await optimizeRepo(repos.make('optimize-idle-'), 0);
	const nothing = await new OptimizeCommand().run('DoorLock', { root: idle, pass: true });
	expect(nothing).toContain('Nothing to optimize in DoorLock');
	expect(await ledgerOf(idle).read()).toEqual([]);
}, 90_000);
