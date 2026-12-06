import { describe, expect, test } from 'vitest';
import { isInfraFailure } from '../../../src/commands/development-tooling/build-command/buildInfraRetry';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import type {
	LadderPorts,
	LadderStepCall,
	ReadyModule
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { wireBrief } from '../../../src/commands/development-tooling/build-command/buildWireBrief';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const badge: ReadyModule = {
	id: 'hub.component.shared-primitives-pill',
	name: 'Pill',
	source: 'packages/hub/src/components/shared-primitives/Pill.svelte',
	import: '@harness/kit/Pill.svelte',
	kit: true,
	purpose: 'Status badge chip',
	inputs: [{ name: 'label', type: 'string', required: true }],
	states: ['default'],
	preview: 'Open',
	facts: ['renders a pill']
};

function setup(overrides: Partial<LadderPorts> = {}) {
	const receipt = receiptFixture(buildPlanFixture(), { parts: 'Pill' });
	const part = receipt.taskBuild!.parts[0];
	const calls: LadderStepCall[] = [];
	const tested: string[] = [];
	const audited: string[] = [];
	const ports: LadderPorts = {
		computer: 'dcnuc3',
		shortlist: [badge],
		rows: [{ id: 'e9', kind: 'text', value: 'Open', box: { x: 0, y: 0, width: 40, height: 18 } }],
		crop: 'output/build-plans/HubListsPage/run-test/shared-1.png',
		scriptWire: () => '<Pill label={label} />',
		auditWireOnly: ({ source }) => (audited.push(source), []),
		runStep: async (call) => {
			calls.push(call);
			return {
				status: 'review',
				checkpoint: 'chk',
				costUsd: call.way === 'script-wire' ? 0 : 0.02,
				checkPassed: true,
				source: '<Pill label={label} />',
				queuedMinutes: 0.25
			};
		},
		runTester: async (step) => (tested.push(step), { passed: true, detail: '1 rows seen' }),
		reserve: async () => true,
		release: () => undefined,
		record: async (row) => {
			part.stages.push(row);
			receipt.costUsd += row.costUsd;
		},
		...overrides
	};
	return { receipt, part, calls, tested, audited, ports };
}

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
	});
});
