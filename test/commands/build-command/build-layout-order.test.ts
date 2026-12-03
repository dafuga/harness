import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	BuildPart,
	PublishedPlan
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const shared = 'packages/hub/src/components/shared-primitives';
const topBar = { unit: 'hub.TopBar', source: `${shared}/TopBar.svelte`, unchanged: true };

/**
 * The Lists plan with two shared layout parts, as the plan side is assumed to name them
 * (`kind: 'layout'`, `reuse: { unit, source, unchanged }`): a sidebar two sections use, to be
 * built, and a top bar the plan maps to a component an earlier page's build left in the app.
 */
function layoutPlan(): PublishedPlan {
	const plan = buildPlanFixture();
	const part = (name: string, usedBy: string[]) => ({ name, description: name, usedBy });
	const layouts = [
		{ ...part('Sidebar', ['Header', 'Lists table']), kind: 'layout' },
		{ ...part('Top bar', ['HubListsPage']), kind: 'layout', reuse: topBar }
	];
	return { ...plan, shared: [...plan.shared, ...layouts] };
}

type Judged = { passed: boolean; detail: string };

/** A build of that plan on fake effects; `existing` is the tester's verdict on the top bar. */
async function built(existing: Judged = { passed: true, detail: '3 rows seen' }) {
	const fake = fakePorts();
	const judged: string[] = [];
	const plan = layoutPlan();
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = [...plan.main, ...plan.shared].map((part) => part.name);
	const rows = { parts: names.map((part) => ({ part, rows: [] })), page: [] };
	const ports = {
		...fake.ports,
		judge: async () => fixed,
		// The fixed rows name every part; a part's file is whatever was landed or was there.
		source: async (path: string) => (path === fixed.rows ? JSON.stringify(rows) : '<p>part</p>'),
		judgeExisting: async (_: unknown, part: BuildPart) => (judged.push(part.target), existing)
	};
	const receipt = receiptFixture(plan);
	const result = await runTaskBuild(receipt, plan, ports, async () => undefined);
	const part = (name: string) => result.taskBuild!.parts.find((row) => row.name === name)!;
	const calls = fake.calls.map((call) => call.split(' ').slice(0, 3).join(' '));
	return { result, part, calls, judged, notes: fake.notes };
}

describe('shared layout parts in a build', () => {
	test('a layout part is one shared part, ordered before components, sections and the page', () => {
		const { parts } = receiptFixture(layoutPlan()).taskBuild!;
		expect(parts.map((part) => `${part.kind} ${part.component}`)).toEqual([
			'layout Sidebar',
			'layout TopBar',
			'component Pill',
			'component ListRow',
			'section HubListsHeader',
			'section HubListsListsTable',
			'page HubListsPage'
		]);
		const sidebar = parts[0];
		expect(sidebar).toMatchObject({ target: `${shared}/Sidebar.svelte`, reused: false });
		expect(sidebar.existing).toBeUndefined();
		// Both sections compose the one sidebar; the page composes the one top bar.
		const users = parts.filter((part) => part.uses.includes('Sidebar'));
		expect(users.map((part) => part.component)).toEqual(['HubListsHeader', 'HubListsListsTable']);
		expect(parts[6].uses).toContain('Top bar');
	});

	test('layout parts are built once, in the first wave, before any other part starts', async () => {
		const { calls, result } = await built();
		const work = calls.filter((call) => call.startsWith('work') || call.startsWith('land'));
		expect(work).toEqual([
			'work build-zv81my49pj hub.Sidebar',
			'land Sidebar',
			'work build-zv81my49pj hub.Pill',
			'land Pill',
			'work build-zv81my49pj hub.ListRow',
			'work build-zv81my49pj hub.HubListsHeader',
			'land ListRow,HubListsHeader',
			'work build-zv81my49pj hub.HubListsListsTable',
			'land HubListsListsTable',
			'work build-zv81my49pj hub.HubListsPage',
			'land HubListsPage'
		]);
		expect(result.status).toBe('built');
	});
});

describe('a part the plan maps to an existing component', () => {
	test('it is wired and judged as it is, not built', async () => {
		const { calls, part, judged } = await built();
		const bar = part('Top bar');
		expect(bar).toMatchObject({
			...{ kind: 'layout', target: topBar.source, module: 'hub.TopBar', reused: false },
			existing: { unit: 'hub.TopBar', unchanged: true },
			way: 'script-wire'
		});
		expect(judged).toEqual([topBar.source]);
		expect(calls.filter((call) => /top-?bar/i.test(call))).toEqual([]);
		expect(calls[1]).toBe(
			'register Sidebar,Pill,ListRow,HubListsHeader,HubListsListsTable,HubListsPage'
		);
		expect(bar.stages).toMatchObject([
			{
				...{ stage: 'tester', actor: 'harness part tester', result: 'pass', costUsd: 0 },
				detail: `existing unit hub.TopBar (${topBar.source}) matches its design: 3 rows seen`
			}
		]);
	});

	test('an existing component that differs from the design is its own outcome, never retried', async () => {
		const seen =
			'shared-6.png [picture] expected: background rgb(250,252,254) (white) behind the content, as the design crop draws it; seen: background rgb(117,82,0) (dark brown)';
		const { result, part, calls, judged } = await built({ passed: false, detail: seen });
		expect(part('Top bar').stages).toMatchObject([
			{
				...{ stage: 'tester', result: 'fail', cause: 'differs', costUsd: 0 },
				detail: `existing component differs from the design: unit hub.TopBar (${topBar.source}): ${seen}`
			}
		]);
		expect(judged).toHaveLength(1);
		expect(calls.filter((call) => call.startsWith('retry'))).toEqual([]);
		// The page composes the top bar: it is not started on a component that is not the design's.
		expect(part('HubListsPage').stages).toEqual([]);
		expect(result.status).toBe('build-blocked');
	});
});
