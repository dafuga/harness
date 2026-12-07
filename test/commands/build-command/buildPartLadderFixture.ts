import type {
	LadderPorts,
	LadderStepCall,
	ReadyModule
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import type { WorkerOutcome } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

export const badge: ReadyModule = {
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

export function setup(overrides: Partial<LadderPorts> = {}) {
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

export const judge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'ab12'.repeat(16)
};
/** The tester's verdict on code a worker wrote, as build 1ye21rp7gq kept it for SegmentedControl. */
export const rowsFailed =
	'shared-3.png expected the part 193x26 px, the size the design crop draws it; seen 195x29 px (+2 more)';
export const checkFailed = {
	status: 'failed',
	error: 'Declared task check failed after 2 rounds.'
};
export const sonnet = { model: 'claude-sonnet-5-5', intelligence: 'high' };

/**
 * A judged build of the Pill alone: `outcome` is its worker, run by run; the tester's verdict names
 * failing rows until a run passes. Gives who the build asked to write each round. The fake worker
 * reports the model it was asked for, as a real one does.
 */
export async function pillRounds(
	outcome: (run: number) => Partial<WorkerOutcome>,
	receipt = pillReceipt()
) {
	const fake = fakePorts((_module, run) => outcome(run));
	const { source, work } = fake.ports;
	const coders: unknown[] = [];
	const fixed = { parts: [{ part: 'Pill', rows: [] }], page: [] };
	fake.ports.judge = async () => ({ ...judge, out: '/builds/part-tester/HubListsPage/run-test' });
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : source(path));
	let passed = false;
	fake.ports.verdict = async () => (passed ? '2 rows seen' : rowsFailed);
	fake.ports.work = async (...asked: Parameters<typeof work>) => {
		const { coder } = Object(asked[3]) as { coder?: typeof sonnet };
		coders.push(coder ?? 'default');
		const worked = await work(...asked);
		passed = worked.checkPassed;
		return coder ? { ...worked, model: coder.model } : worked;
	};
	const result = await runTaskBuild(receipt, buildPlanFixture(), fake.ports, async () => undefined);
	const pill = result.taskBuild!.parts[0];
	const wrote = pill.stages.filter((row) => row.stage === 'code').map((row) => row.actor);
	return { fake, coders, result, pill, wrote };
}
export const pillReceipt = () => receiptFixture(buildPlanFixture(), { parts: 'Pill' });
