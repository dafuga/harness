import { describe, expect, test } from 'vitest';
import { isInfraFailure } from '../../../src/commands/development-tooling/build-command/buildInfraRetry';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { wireBrief } from '../../../src/commands/development-tooling/build-command/buildWireBrief';
import { badge, setup } from './buildPartLadderFixture';

describe('Phase 3 wire-first ladder order and wire-only audit', () => {
	test('script-wire passes at USD 0 and records way, step, computer and queuedMinutes', async () => {
		const { receipt, part, calls, audited, tested, ports } = setup();
		expect(await runPartLadder(part, ports)).toBe(true);
		expect(calls.map((c) => c.step)).toEqual(['script-wire']);
		expect(audited).toHaveLength(1);
		expect(tested).toEqual(['script-wire']);
		expect(part).toMatchObject({ way: 'script-wire', step: 'script-wire', computer: 'dcnuc3' });
		expect(part.stages.at(-1)).toMatchObject({
			stage: 'tester',
			result: 'pass',
			way: 'script-wire',
			step: 'script-wire',
			computer: 'dcnuc3'
		});
		expect(part.stages[0]).toMatchObject({ queuedMinutes: 0.25 });
		expect(receipt.costUsd).toBe(0);
		expect(taskBuildSchema.safeParse(receipt.taskBuild).success).toBe(true);
	});

	test('wire-only audit refusal blocks tester admission and passes refusal into haiku-wire-2', async () => {
		const { part, calls, tested, ports } = setup({
			auditWireOnly: ({ source }) =>
				source.includes('bad') ? [{ rule: 'wire-only', message: 'native <div> found' }] : [],
			scriptWire: () => '<div>bad</div>',
			runStep: async (call) => {
				calls.push(call);
				const source = call.step === 'haiku-wire-2' ? '<Pill label={label} />' : '<div>bad</div>';
				return { status: 'review', checkpoint: 'chk', costUsd: 0.01, checkPassed: true, source };
			}
		});
		expect(await runPartLadder(part, ports)).toBe(true);
		expect(calls.map((c) => c.step)).toEqual(['script-wire', 'haiku-wire-1', 'haiku-wire-2']);
		expect(tested).toEqual(['haiku-wire-2']);
		expect(calls[2].refusal).toContain('native <div> found');
		expect(part).toMatchObject({ way: 'wire', step: 'haiku-wire-2', computer: 'dcnuc3' });
	});
});

describe('Phase 3 full retry sequence', () => {
	test('full fallback sequence runs script -> 2x haiku wire -> 3x haiku write at max effort -> contract block', async () => {
		const { part, calls, audited, ports } = setup({
			runTester: async () => ({ passed: false, detail: 'row e9 missing' })
		});
		expect(await runPartLadder(part, ports)).toBe(false);
		expect(calls.map((c) => `${c.step}:${c.model}:${c.intelligence}`)).toEqual([
			'script-wire:script:max',
			'haiku-wire-1:claude-haiku-5-5:max',
			'haiku-wire-2:claude-haiku-5-5:max',
			'haiku-write-1:claude-haiku-5-5:max',
			'haiku-write-2:claude-haiku-5-5:max',
			'haiku-write-3:claude-haiku-5-5:max'
		]);
		// Wire-only audit runs only on script/Haiku wiring attempts, never on write attempts.
		expect(audited).toHaveLength(3);
		expect(part.stages.at(-1)).toMatchObject({
			stage: 'tester',
			result: 'fail',
			cause: 'contract',
			way: 'write',
			step: 'haiku-write-3'
		});
	});
});

describe('Phase 1 infra retries and inline wire brief', () => {
	test('timeout, quota, SQLite lock and lost-connection failures retry same step without spending a try', async () => {
		expect(isInfraFailure('Request timed out after 120s')).toBe(true);
		expect(isInfraFailure('HTTP 429 rate limit exceeded')).toBe(true);
		expect(isInfraFailure('SQLITE_BUSY: database is locked')).toBe(true);
		expect(isInfraFailure('read ECONNRESET socket hang up')).toBe(true);
		expect(isInfraFailure('worker idle: no result')).toBe(true);
		expect(isInfraFailure('worker stalled')).toBe(true);
		expect(isInfraFailure('Task CLI timed out: it printed nothing for too long.')).toBe(true);
		// #1247/#1248: an active 15-min wall overrun is not a silent stall and must not burn free infra retries.
		expect(isInfraFailure('Task CLI timed out.')).toBe(false);
		expect(isInfraFailure('worker failed: Task CLI timed out.')).toBe(false);
		expect(isInfraFailure('Invalid API key · Please run /login')).toBe(false);
		let tries = 0;
		const { part, calls, ports } = setup({
			shortlist: [],
			runStep: async (call) => {
				calls.push(call);
				tries++;
				if (tries === 1)
					return {
						status: 'failed',
						error: 'SQLITE_BUSY: database is locked',
						costUsd: 0,
						checkPassed: false
					};
				if (tries === 2)
					return { status: 'failed', error: 'read ECONNRESET', costUsd: 0, checkPassed: false };
				return { status: 'review', checkpoint: 'chk', costUsd: 0.02, checkPassed: true };
			}
		});
		expect(await runPartLadder(part, ports)).toBe(true);
		expect(calls.map((c) => c.step)).toEqual(['haiku-write-1', 'haiku-write-1', 'haiku-write-1']);
		expect(part.stages.filter((s) => s.cause === 'infra')).toHaveLength(2);
		expect(part).toMatchObject({ way: 'write', step: 'haiku-write-1' });
	});

	test('wireBrief includes crop, contract rows, typed shortlist inputs and retry refusal inline', () => {
		const text = wireBrief({
			crop: 'output/build-plans/HubListsPage/run-test/shared-1.png',
			rows: [{ id: 'e9', kind: 'text', value: 'Open', box: { x: 0, y: 0, width: 40, height: 18 } }],
			shortlist: [badge],
			refusal: 'native <div> found'
		});
		expect(text).toContain('shared-1.png');
		expect(text).toContain('e9 text "Open"');
		expect(text).toContain('@harness/kit/Pill.svelte');
		expect(text).toContain('label: string (required)');
		expect(text).toContain('native <div> found');
		expect(text).toMatch(/do not run `harness` CLI commands/i);
	});
});

test('resource gate wait reasons classify as infra failures', () => {
	expect(isInfraFailure('waiting for resources (CPU reserve is exhausted)')).toBe(true);
	expect(isInfraFailure('waiting for resources (Waiting for CPU and memory reservations)')).toBe(
		true
	);
	expect(isInfraFailure('CPU reserve is exhausted')).toBe(true);
	expect(isInfraFailure('Memory reserve is exhausted')).toBe(true);
	expect(isInfraFailure('Resource telemetry is unavailable or stale')).toBe(true);
	expect(isInfraFailure('Waiting for CPU and memory reservations')).toBe(true);
});
