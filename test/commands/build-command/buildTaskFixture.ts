import { setImmediate } from 'node:timers';
import { BoundedCommandFailure } from '../../../src/adapters/execution-runtimes/bounded-command-adapter/commandFailure';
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
		// As published plans have it: data names the design elements that show it, never a part.
		data: [
			{
				name: 'Open lists',
				description: 'Lists the user can open',
				usedBy: ['List rows "Groceries" and "Chores" (e12–e40)']
			},
			{
				name: 'Item count',
				description: 'Items in each list',
				usedBy: ['Row count "12 items" (e15)']
			}
		]
	};
}

/** Shared leaves, each used by one section, and sections used by the page: three wide waves. */
export function wideBuildPlanFixture(shared = 26, sections = 9): PublishedPlan {
	const page = 'HubListDetailPage';
	const section = (index: number) => `Section ${(index % sections) + 1}`;
	return {
		...buildPlanFixture(),
		name: page,
		main: [
			{ name: page, description: 'The detail page', usedBy: [] },
			...Array.from({ length: sections }, (_, index) => ({
				name: section(index),
				description: `Section ${index + 1}`,
				usedBy: [page]
			}))
		],
		shared: Array.from({ length: shared }, (_, index) => ({
			name: `Part ${index + 1}`,
			description: `Shared part ${index + 1}`,
			usedBy: [section(index)]
		})),
		data: []
	};
}

/** `parts` is the value of `--parts`; `exists` says which part files the tree holds already. */
export function receiptFixture(
	plan = buildPlanFixture(),
	limits: {
		concurrency?: number;
		reserveUsd?: number;
		parts?: string;
		exists?: (path: string) => boolean;
	} = {}
): LiveReceipt {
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
			exists: () => false,
			...limits
		})
	};
}

/** A built part as a worker lands it: props declared in its script, markup below. */
export function partSourceFixture(path: string) {
	return [
		'<script module lang="ts">',
		"\texport const example = { label: 'Milk', tone: 'ok' as const };",
		'</script>',
		'',
		'<script lang="ts">',
		`\tlet { label, tone = 'ok' }: { label: string; tone?: 'ok' | 'late' } = $props(); // ${path}`,
		'</script>',
		'',
		'<span class="built-part">{label}</span>'
	].join('\n');
}

/** These plans hold no design tree: the build fixes no rows and a part's own test is its check. */
const noJudge = {
	judge: async () => undefined,
	forget: async () => undefined,
	verdict: async () => undefined
};

const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

/** What a command gives when the runtime could not start or watch its child: it said nothing. */
const lostChild = () =>
	Object.assign(
		new BoundedCommandFailure('EBADF: bad file descriptor, epoll_ctl', Buffer.alloc(0), ''),
		{ code: 'EBADF' }
	);

/** The queue's add: `lost` adds first fail as a lost child, having run or not; an id is added once. */
function fakeAdd(
	fail: { add?: string; lost?: number; ran?: boolean },
	calls: string[],
	added: Record<string, unknown>[]
) {
	let lost = fail.lost ?? 0;
	return async (input: Record<string, unknown>) => {
		calls.push(`add ${String(input.id)}`);
		if (fail.add) throw new Error(fail.add);
		if (added.some((row) => row.id === input.id))
			throw new Error('Task id already exists; wanted contracts are immutable.');
		const lose = lost-- > 0;
		if (!lose || fail.ran) added.push(input);
		if (lose) throw lostChild();
	};
}

const fakeRegister = (calls: string[]) => async (targets: { target: string; title: string }[]) => {
	calls.push(`register ${targets.map((row) => row.title).join(',')}`);
	return targets.map((row) => ({ module: `hub.${row.title}`, commit: 'c0ffee' }));
};
const fakeHandoff = (handed: string[]) => async (input: { part: { component: string } }) => {
	handed.push(input.part.component);
	return { evidence: `/evidence/${input.part.component}`, doctor: 'doctor1234' };
};

/**
 * Fake task-queue effects that record every call; each clock read advances one minute.
 * A worker turn stays in flight for `ticks(index)` event-loop turns, so parallel turns overlap.
 */
export function fakePorts(
	outcome: Partial<WorkerOutcome> | ((module: string, run: number) => Partial<WorkerOutcome>) = {},
	fail: { add?: string; lost?: number; ran?: boolean; sheet?: string } = {},
	ticks: (index: number) => number = () => 1
) {
	const calls: string[] = [];
	const notes: string[] = [];
	/** Each worker run with the judged turns the build allowed it. */
	const turns: [string, number | undefined][] = [];
	const handed: string[] = [];
	const added: Record<string, unknown>[] = [];
	const landed = new Set<string>();
	/** How many times each module's worker has run, so an outcome can change from run to run. */
	const runs = new Map<string, number>();
	let clock = 0;
	let started = 0;
	let flying = 0;
	let peak = 0;
	const effects = {
		registerTargets: fakeRegister(calls),
		retry: async (task: string) => void calls.push(`retry ${task}`),
		feature: async (input: { id: string }) => void calls.push(`feature ${input.id}`),
		add: fakeAdd(fail, calls, added),
		// A part's file is on the build branch only once its wave has landed.
		source: async (path: string) => (landed.has(path) ? partSourceFixture(path) : undefined),
		work: async (worker: string, module: string, files: string[], allowed?: number) => {
			calls.push(`work ${worker} ${module} ${files.join(',')}`);
			turns.push([module, allowed]);
			const run = (runs.get(module) ?? 0) + 1;
			runs.set(module, run);
			peak = Math.max(peak, ++flying);
			for (let left = ticks(started++); left > 0; left--) await turn();
			flying--;
			return {
				status: 'review',
				checkpoint: 'beef',
				model: 'claude-haiku-5-5',
				costUsd: 0.5,
				checkPassed: true,
				...(typeof outcome === 'function' ? outcome(module, run) : outcome)
			};
		},
		land: async (parts: { component: string; files: string[] }[]) => {
			calls.push(`land ${parts.map((row) => row.component).join(',')}`);
			for (const file of parts.flatMap((row) => row.files)) landed.add(file);
			return 'f00d';
		},
		...noJudge,
		// The sheet of the build's parts beside the tester's folder; `fail.sheet` is a browser that will not start.
		sheet: async (build: { parts: unknown[] }, plan: { name: string }) => {
			if (fail.sheet) throw new Error(fail.sheet);
			return `/tested/${plan.name}/sheet-of-${build.parts.length}.png`;
		},
		note: async (text: string) => void notes.push(text),
		handoff: fakeHandoff(handed),
		now: () => (clock += 60_000)
	};
	const ports: TaskBuildPorts = effects;
	return { ports, calls, notes, turns, handed, added, peak: () => peak };
}
