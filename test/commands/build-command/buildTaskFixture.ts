import type {
	PublishedPlan,
	TaskBuildPorts,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';

export function buildPlanFixture(): PublishedPlan {
	return {
		name: 'HubListsPage',
		folder: 'output/build-plans/HubListsPage/run-test',
		designRevision: 'abc123',
		approvalItem: 'bwstjgkvak',
		artboards: ['designs/pages/HubListsPage/desktop.html'],
		main: [
			{ name: 'Header', description: 'Title and New list button', usedBy: ['desktop'] },
			{ name: 'Lists table', description: 'One row per list', usedBy: ['desktop'] }
		],
		shared: [{ name: 'Pill', description: 'Status chip', usedBy: ['Lists table'] }],
		data: [
			{ name: 'Open lists', description: 'Lists the user can open', usedBy: ['Lists table'] },
			{ name: 'Item count', description: 'Items in each list', usedBy: ['Lists table'] }
		]
	};
}

export function receiptFixture(): LiveReceipt {
	const plan = buildPlanFixture();
	return {
		kind: 'page',
		name: plan.name,
		goal: 'Build the Lists page',
		item: 'zv81my49pj',
		budgetUsd: 15,
		stages: ['inventory', 'design', 'review', 'contracts', 'check-data', 'code', 'tester'],
		schemaVersion: 1,
		mode: 'live',
		inventory: {} as LiveReceipt['inventory'],
		status: 'awaiting-design',
		costUsd: 0,
		inventoryMinutes: 0,
		taskBuild: newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
			codeModel: 'claude-opus-5-5',
			intelligence: 'high'
		})
	};
}

/** Fake task-queue effects that record every call; each clock read advances one minute. */
export function fakePorts(outcome: Partial<WorkerOutcome> = {}, fail: { add?: string } = {}) {
	const calls: string[] = [];
	let clock = 0;
	const ports: TaskBuildPorts = {
		registerTarget: async (target) => {
			calls.push(`register ${target}`);
			return { module: 'hub.page.lists', commit: 'c0ffee' };
		},
		feature: async (input) => void calls.push(`feature ${input.id}`),
		add: async (input) => {
			calls.push(`add ${String(input.id)}`);
			if (fail.add) throw new Error(fail.add);
		},
		work: async (worker, module, files) => {
			calls.push(`work ${worker} ${module} ${files.join(',')}`);
			return {
				status: 'review',
				checkpoint: 'beef',
				model: 'claude-opus-5-5',
				costUsd: 2.5,
				checkPassed: true,
				...outcome
			};
		},
		now: () => (clock += 60_000)
	};
	return { ports, calls };
}
