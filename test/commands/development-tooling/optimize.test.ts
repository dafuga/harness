import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { FactoryBuiltStepResult } from '../../../src/commands/development-tooling/factory-command/factoryBuild.types';
import { recordFactoryRun } from '../../../src/commands/development-tooling/factory-command/recordFactoryRun';
import { OptimizeCommand } from '../../../src/commands/development-tooling/OptimizeCommand';
import { readFactorySpec } from '../../../src/commands/development-tooling/optimize-command/readFactoryOptimizeStatus';
import { FactoryRunLog } from '../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryRunLog';
import type { FactoryRunSummary } from '../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryRunSummary.types';

const sonnet = { model: 'claude-sonnet-5-5', effort: 'high' as const };
let root = '';

/** DoorLock with its last step made an AI step on Sonnet 5.5, saved as a project's factory design. */
async function writeDoorLock(): Promise<void> {
	const fixture = 'packages/factory-runtime/fixtures/door-lock.factory.json';
	const spec = JSON.parse(await readFile(fixture, 'utf8')) as {
		steps: Array<Record<string, unknown>>;
	};
	const last = spec.steps[spec.steps.length - 1];
	Object.assign(last, {
		kind: 'ai',
		ai: {
			...sonnet,
			fallbackOrder: ['claude-haiku-5-5'],
			promptFile: 'prompts/record-event.md',
			tools: [],
			spendCap: { perRunUsd: 1, perMinuteUsd: 1 },
			timeoutMs: 60_000,
			validationCheck: { name: 'shape', mode: 'shape' }
		}
	});
	await mkdir(join(root, 'designs/factories/DoorLock'), { recursive: true });
	await writeFile(join(root, 'designs/factories/DoorLock/factory.json'), JSON.stringify(spec));
}

function run(index: number): FactoryRunSummary {
	const step = (stepId: string, costUsd: number) => ({
		stepId,
		kind: 'code' as const,
		status: 'passed' as const,
		branches: 1,
		attempts: 1,
		costUsd,
		durationMs: 200
	});
	return {
		factory: 'DoorLock',
		runId: `run-${index}`,
		mode: 'mock',
		commit: 'abc',
		recordedAt: '2026-12-08T16:00:00.000Z',
		status: 'passed',
		spentUsd: 0.05,
		steps: [
			step('verifyPin', 0),
			step('actuateBolt', 0),
			{ ...step('recordEvent', 0.05), kind: 'ai', ...sonnet, durationMs: 4000 }
		]
	};
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'optimize-command-'));
	await writeDoorLock();
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

test('shows each step as not yet before enough runs are recorded', async () => {
	const text = await new OptimizeCommand().run('DoorLock', { root });
	expect(text).toContain('Factory DoorLock: 0 recorded runs, 0 optimizations tried.');
	expect(text).toMatch(/recordEvent\s+ai\s+claude-sonnet-5-5 high\s+0\s+-\s+-\s+-\s+not yet/);
	expect(text).toContain('No steps need optimization (3 steps).');
});

test('flags the Sonnet step after three good runs and prints the pass command', async () => {
	const log = new FactoryRunLog(root, 'DoorLock');
	for (const index of [1, 2, 3]) await log.append(run(index));
	const text = await new OptimizeCommand().run('DoorLock', { root });
	expect(text).toMatch(
		/recordEvent .*100%\s+\$0\.0500\s+4\.0s\s+needs optimization\s+on claude-sonnet-5-5 high; next try claude-sonnet-5-5 medium/
	);
	expect(text).toContain(
		'1 of 3 steps need optimization: run harness optimize factory DoorLock --pass'
	);
	const report = JSON.parse(await new OptimizeCommand().run('DoorLock', { root, json: true }));
	expect(report).toMatchObject({ factory: 'DoorLock', runs: 3, needsOptimization: 1 });
	expect(report.rows.map((row: { status: string }) => row.status)).toEqual([
		'not yet',
		'not yet',
		'needs optimization'
	]);
});

test('names the missing design and refuses unsafe factory names', async () => {
	await expect(new OptimizeCommand().run('Missing', { root })).rejects.toThrow(
		'harness design factory Missing'
	);
	await expect(new OptimizeCommand().run('../x', { root })).rejects.toThrow('Invalid factory name');
});

test('reads the runs.jsonl lines that build step 5 writes', async () => {
	const spec = await readFactorySpec(root, 'DoorLock');
	const built = (stepId: string, costUsd: number) =>
		({
			stepId,
			status: 'passed',
			attempts: 1,
			costUsd,
			startedAt: 0,
			finishedAt: 4000
		}) as FactoryBuiltStepResult;
	for (let index = 0; index < 3; index += 1) {
		const steps = [built('verifyPin', 0), built('actuateBolt', 0), built('recordEvent', 0.05)];
		await recordFactoryRun({ root, spec, mode: 'mock', steps });
	}
	const text = await new OptimizeCommand().run('DoorLock', { root });
	expect(text).toContain('Factory DoorLock: 3 recorded runs, 0 optimizations tried.');
	expect(text).toMatch(/recordEvent .*3\s+100%\s+\$0\.0500\s+4\.0s\s+needs optimization/);
});
