import { describe, expect, test } from 'vitest';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuildTargetInput } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const shared = 'packages/hub/src/components/shared-primitives/';
const names = '"Pill", "List row", "Header", "Lists table", "HubListsPage"';

/** A receipt as `harness build page HubListsPage --parts <parts>` starts it. */
const selected = (parts: string, exists: (path: string) => boolean = () => false) =>
	receiptFixture(buildPlanFixture(), { parts, exists });

async function run(receipt: LiveReceipt, fake = fakePorts()) {
	const seeded: BuildTargetInput[] = [];
	const register = fake.ports.registerTargets;
	fake.ports.registerTargets = (targets) => (seeded.push(...targets), register(targets));
	const result = await runTaskBuild(receipt, buildPlanFixture(), fake.ports, async () => undefined);
	const calls = fake.calls.map((call) =>
		call.startsWith('work') ? `work ${call.split(' ')[2]}` : call
	);
	const untouched = result
		.taskBuild!.parts.filter((part) => !part.stages.length && !part.module && !part.landed)
		.map((part) => part.name);
	return { result, calls, seeded, untouched, notes: fake.notes };
}

describe('build --parts selection', () => {
	test('names are trimmed, matched exactly and kept in plan order beside every planned part', () => {
		const build = selected(' Header ,Pill,Header').taskBuild!;
		expect(build).toMatchObject({ selected: ['Pill', 'Header'] });
		expect(build.parts).toHaveLength(5);
		expect(receiptFixture().taskBuild).not.toHaveProperty('selected');
	});

	test('a name the plan does not have is refused with the names it has', () => {
		expect(() => selected('Pill, header')).toThrow(
			`--parts names "header", which the plan does not have. The plan's parts are: ${names}.`
		);
		expect(() => selected(' , ')).toThrow(`--parts names no part. The plan's parts are: ${names}.`);
	});

	test('a part that composes a part neither selected nor built is refused by name', () => {
		expect(() => selected('Lists table')).toThrow(
			'A selected part composes a part that is neither selected nor built: "Lists table" composes "List row". Add it to --parts.'
		);
		// The rule holds at every level: a selected child needs its own children too.
		expect(() => selected('Lists table, List row')).toThrow('"List row" composes "Pill"');
		expect(() => selected('HubListsPage, Header')).toThrow('"HubListsPage" composes "Lists table"');
	});

	test('a composed part whose file the tree holds already needs no selection', () => {
		const build = selected('List row', (path) => path === `${shared}Pill.svelte`).taskBuild;
		expect(build).toMatchObject({ selected: ['List row'] });
	});
});

describe('a build of selected parts', () => {
	test('only the selected parts are seeded, built, tested and landed, and the build ends parts-built', async () => {
		const { result, calls, seeded, untouched, notes } = await run(selected('Pill, Header'));
		expect(calls).toEqual([
			'feature build-zv81my49pj',
			'register Pill,HubListsHeader',
			'add build-zv81my49pj-pill',
			'add build-zv81my49pj-hub-lists-header',
			'work hub.Pill',
			'work hub.HubListsHeader',
			'land Pill,HubListsHeader'
		]);
		// Each selected part is registered with its kind and test, so its scaffold template is written.
		expect(seeded.map((row) => `${row.title} ${row.kind} ${row.test}`)).toEqual([
			'Pill component packages/hub/test/components/shared-primitives/pill.test.ts',
			'HubListsHeader section packages/hub/test/components/planning-collaboration/hub-lists-header.test.ts'
		]);
		expect(result).toMatchObject({
			status: 'parts-built',
			costUsd: 1,
			taskBuild: { selected: ['Pill', 'Header'] }
		});
		expect(untouched).toEqual(['List row', 'Lists table', 'HubListsPage']);
		expect(notes[0]).toMatch(/registered 2 targets in one commit/);
		expect(notes[1]).toMatch(/wave 1 of 1 \| 2 parts, up to 12 at once .* 2 passed, 0 failed/);
		expect(notes).toHaveLength(2);
	});

	test('a selected part and the selected part that composes it build in two waves', async () => {
		const { result, calls, untouched } = await run(selected('List row, Pill'));
		expect(calls.slice(2)).toEqual([
			'add build-zv81my49pj-pill',
			'work hub.Pill',
			'land Pill',
			'add build-zv81my49pj-list-row',
			'work hub.ListRow',
			'land ListRow'
		]);
		expect(result.status).toBe('parts-built');
		expect(untouched).toEqual(['Header', 'Lists table', 'HubListsPage']);
	});
});

describe('selected part outcomes', () => {
	test('a selected part climbs its ladder and passes its tester like any part; a failure blocks the build', async () => {
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.Pill' }));
		const { result, calls } = await run(selected('Pill, Header'), fake);
		expect(calls.filter((call) => call.startsWith('work')).sort()).toEqual([
			'work hub.HubListsHeader',
			'work hub.Pill',
			'work hub.Pill',
			'work hub.Pill'
		]);
		expect(calls.at(-1)).toBe('land HubListsHeader');
		expect(result.status).toBe('build-blocked');
		expect(result.taskBuild!.parts[0].stages.at(-1)).toMatchObject({
			...{ stage: 'tester', result: 'fail' },
			cause: 'contract'
		});
	});

	test('a selection of every part ends built', async () => {
		const { result, untouched } = await run(
			selected('HubListsPage,Lists table,Header,List row,Pill')
		);
		expect(result.status).toBe('built');
		expect(untouched).toEqual([]);
	});
});

describe('continue on a build of selected parts', () => {
	test('retries the blocked selected part and never starts the parts left out', async () => {
		const receipt = selected('Pill, Header');
		// A lost login spends no step: the part is blocked with its whole ladder still to climb.
		const stopped = { status: 'failed', error: 'Invalid API key · Please run /login', costUsd: 0 };
		await run(
			receipt,
			fakePorts((module) => (module === 'hub.Pill' ? { ...stopped, checkPassed: false } : {}))
		);
		const { result, calls, untouched } = await run(receipt);
		expect(calls).toEqual(['retry build-zv81my49pj-pill', 'work hub.Pill', 'land Pill']);
		expect(result).toMatchObject({
			status: 'parts-built',
			taskBuild: { selected: ['Pill', 'Header'] }
		});
		expect(untouched).toEqual(['List row', 'Lists table', 'HubListsPage']);
	});

	test('starts nothing once the selected parts are built', async () => {
		const receipt = selected('Pill, Header');
		await run(receipt);
		const { result, calls } = await run(receipt);
		expect(calls).toEqual([]);
		expect(result.status).toBe('parts-built');
	});

	test('page brief requires top-level keys of example in $props() so swap render replaces them', () => {
		const plan = buildPlanFixture();
		const built = newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
			codeModel: 'claude-haiku-5-5',
			intelligence: 'medium',
			exists: () => false
		});
		const page = built.parts.find((p) => p.kind === 'page')!;
		const judge = { rows: 'part-rows.json', hash: 'ab12', out: '/builds/part-tester' };
		const { instructions } = buildTaskInput(plan, built, page, {
			module: 'hub.page.lists',
			rows: { part: page.name, rows: [] },
			judge
		});
		expect(instructions).toContain('top-level key of example');
		expect(instructions).toContain('$props()');
	});
});
