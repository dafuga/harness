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
		artboards: ['designs/pages/HubListsPage/desktop.html', 'designs/pages/HubListsPage/phone.html'],
		main: [
			{ name: 'HubListsPage', description: 'The Lists page', usedBy: [], image: 'artboard-0.png' },
			{ name: 'Header', description: 'Title and New list button', usedBy: ['HubListsPage'] },
			{ name: 'Lists table', description: 'One row per list', usedBy: ['HubListsPage'] }
		],
		// Listed parent-first, as plans list them; the build still starts from the leaves.
		shared: [
			{ name: 'List row', description: 'One list', usedBy: ['Lists table'], decision: 'adapt' },
			{ name: 'Pill', description: 'Status chip', usedBy: ['List row'], image: 'shared-1.png' }
		],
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
		budgetUsd: 5,
		stages: ['inventory', 'design', 'review', 'contracts', 'check-data', 'code', 'tester'],
		schemaVersion: 1,
		mode: 'live',
		inventory: {} as LiveReceipt['inventory'],
		status: 'awaiting-design',
		costUsd: 0,
		inventoryMinutes: 0,
		taskBuild: newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
			codeModel: 'claude-haiku-5-5',
			intelligence: 'medium',
			exists: () => false
		})
	};
}

/** Fake task-queue effects that record every call; each clock read advances one minute. */
export function fakePorts(
	outcome: Partial<WorkerOutcome> | ((module: string) => Partial<WorkerOutcome>) = {},
	fail: { add?: string } = {}
) {
	const calls: string[] = [];
	let clock = 0;
	const ports: TaskBuildPorts = {
		registerTarget: async (target, title) => {
			calls.push(`register ${target}`);
			return { module: `hub.${title}`, commit: 'c0ffee' };
		},
		retry: async (task) => void calls.push(`retry ${task}`),
		land: async (commit) => void calls.push(`land ${commit}`),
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
				model: 'claude-haiku-5-5',
				costUsd: 0.5,
				checkPassed: true,
				...(typeof outcome === 'function' ? outcome(module) : outcome)
			};
		},
		now: () => (clock += 60_000)
	};
	return { ports, calls };
}
