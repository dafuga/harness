import type {
	LadderPorts,
	LadderStepCall,
	ReadyModule
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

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
