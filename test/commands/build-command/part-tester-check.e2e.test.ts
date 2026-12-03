import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	fixtureFile,
	partTesterWorkspace,
	realPlanFiles,
	realPlanFolder
} from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const target = 'packages/hub/src/components/shared-primitives/ShownItemRow.svelte';
let workspace: ReturnType<typeof partTesterWorkspace>;
let out: string;

const check = (...more: string[]) =>
	partTesterCheck(
		['--part', 'Item row', '--target', target, '--rows', rows, '--out', out, ...more],
		workspace.root
	);
const report = (stem: string) =>
	JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;

/** The fixture To do list, judged on the real rows of the part whose crop surrounds the add field. */
async function toDoList(stem: string, wrong: Record<string, boolean> = {}) {
	const list = 'packages/hub/src/components/planning-collaboration/SlotToDoList.svelte';
	const example = JSON.parse(readFileSync(fixtureFile('to-do-list-props.json'), 'utf8'));
	const props = join(out, `${stem}.props.json`);
	mkdirSync(out, { recursive: true });
	writeFileSync(props, JSON.stringify({ ...example, ...wrong }));
	const argv = ['--part', 'To do list', '--kind', 'section', '--target', list, '--rows', rows];
	const exit = await partTesterCheck(
		[...argv, '--out', out, '--stem', stem, '--props', props],
		workspace.root
	);
	const { failures, screenshots } = report(stem);
	return { exit, failures, shots: screenshots.map((path) => path.split('/').at(-1)) };
}

beforeAll(() => {
	workspace = partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	const { check: crops, elements, run } = realPlanFiles();
	const fixed = buildPartRows({ ...run, visual: crops.visual, elements: elements as never });
	writeFileSync(join(workspace.root, rows), JSON.stringify(fixed));
});
afterAll(() => workspace?.remove());

describe('the shared tester run as a part task check', () => {
	test('rows or a tester that differ from the fixed hash judge nothing', async () => {
		const hash = await partTesterHash(workspace.root, rows);
		expect(await check('--stem', 'hashed', '--hash', hash)).toBe(0);
		writeFileSync(join(workspace.root, rows), JSON.stringify({ parts: [], page: [] }));
		expect(await check('--stem', 'weakened', '--hash', hash)).toBe(1);
		expect(existsSync(join(out, 'weakened.json'))).toBe(false);
	}, 120_000);

	test('a section is pictured at both sizes; the phone is looked at, not judged', async () => {
		const { check: crops, elements, run } = realPlanFiles();
		const fixed = buildPartRows({ ...run, visual: crops.visual, elements: elements as never });
		writeFileSync(join(workspace.root, rows), JSON.stringify(fixed));
		expect(await check('--stem', 'section', '--kind', 'section')).toBe(0);
		const seen = report('section');
		expect(seen).toMatchObject({ verdict: 'pass', rows: 5, failures: [] });
		expect(seen.screenshots.map((path) => path.split('/').at(-1))).toEqual([
			'section.example-1440x900.png',
			'section.example-390x844.png',
			'section.swap-1440x900.png'
		]);
		expect(seen.screenshots.every((path) => existsSync(path))).toBe(true);
		expect(seen.notes[0]).toContain('At 390x844 rows and order were not judged');
		expect(seen.advisory?.design).toEqual({ x: 253, y: 261, width: 738, height: 55 });
		expect(seen.advisory?.built?.width).toBeGreaterThan(0);
	}, 120_000);

	test('a part without example props cannot pass: its rows would be unproven', async () => {
		const bare = 'packages/hub/src/components/shared-primitives/NewBadge.svelte';
		const argv = ['--part', 'New badge', '--target', bare, '--rows', rows, '--out', out];
		expect(await partTesterCheck([...argv, '--stem', 'bare'], workspace.root)).toBe(1);
		expect(report('bare').failures[0].seen).toBe('no `example` export');
	}, 120_000);

	test('a part that draws its planned parts again inline cannot pass', async () => {
		const folder = 'packages/hub/src/components/shared-primitives';
		const planned = ['TickCheckbox', 'DragHandleButton', 'NewBadge'].map(
			(name) => `${folder}/${name}.svelte`
		);
		const uses = planned.flatMap((child) => ['--uses', child]);
		const composing = (stem: string) =>
			report(stem).failures.filter((failure) => failure.check === 'compose');
		// Every row of the inline copy is seen, so before this check it passed.
		expect(await check('--stem', 'alone')).toBe(0);
		expect(await check('--stem', 'inline', ...uses)).toBe(1);
		expect(report('inline').verdict).toBe('fail');
		expect(composing('inline').map((failure) => failure.row)).toEqual(planned);
		// The fixture row that imports and renders all three has nothing to answer for here.
		const row = ['--part', 'Item row', '--target', `${folder}/ItemRow.svelte`, '--rows', rows];
		await partTesterCheck([...row, '--out', out, '--stem', 'composed', ...uses], workspace.root);
		expect(composing('composed')).toEqual([]);
	}, 120_000);
});

describe('a part the design draws inside a part that does not compose it', () => {
	test('a part whose crop surrounds another part shows what it is passed, at the design place', async () => {
		const kept = await toDoList('slot-kept');
		expect(kept).toMatchObject({ exit: 0, failures: [] });
		expect(kept.shots).toContain('slot-kept.slot-1440x900.png');
		const dropped = await toDoList('slot-dropped', { slotDropped: true });
		expect(dropped.exit).toBe(1);
		expect(dropped.failures).toMatchObject([
			{
				row: 'slot:addItemEntry',
				check: 'slot',
				expected: 'the part passed as `addItemEntry` (Add item entry) is visible to a person'
			}
		]);
	}, 180_000);

	test('what it is passed must sit where the design draws it, not after the rest', async () => {
		// "Drag to reorder" names seven buttons, so order starts at the first row shown once.
		const below = await toDoList('slot-below', { slotBelow: true });
		expect(below.exit).toBe(1);
		expect(below.failures.every((failure) => failure.check === 'slot')).toBe(true);
		expect(below.failures[0]).toMatchObject({
			row: 'slot:addItemEntry>e87',
			expected: '"addItemEntry slot marker" above checkbox "Oat milk", as the design has them'
		});
	}, 120_000);
});
