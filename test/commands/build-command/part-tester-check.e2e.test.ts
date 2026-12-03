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

/** A fixture part judged on the real rows of its plan part, with the props given. */
async function judged([part, file, kind]: string[], stem: string, example: object) {
	const props = join(out, `${stem}.props.json`);
	mkdirSync(out, { recursive: true });
	writeFileSync(props, JSON.stringify(example));
	const target = `packages/hub/src/components/${file}`;
	const argv = ['--part', part, '--kind', kind, '--target', target, '--rows', rows];
	const exit = await partTesterCheck(
		[...argv, '--out', out, '--stem', stem, '--props', props],
		workspace.root
	);
	const { failures, screenshots } = report(stem);
	return { exit, failures, shots: screenshots.map((path) => path.split('/').at(-1)) };
}

/** The fixture To do list, on the rows of the part whose crop surrounds the add field. */
const toDoList = (stem: string, wrong: Record<string, boolean> = {}) =>
	judged(['To do list', 'planning-collaboration/SlotToDoList.svelte', 'section'], stem, {
		...JSON.parse(readFileSync(fixtureFile('to-do-list-props.json'), 'utf8')),
		...wrong
	});

/** The fixture Card frame, on the real frame part: no rows, cropped at the whole Progress card. */
const cardFrame = (stem: string, wrong: Record<string, boolean> = {}) =>
	judged(['Card frame', 'shared-primitives/CardFrame.svelte', 'component'], stem, wrong);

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
		// As the build passes them: every planned part in one argument (the task queue caps arguments).
		const uses = ['--uses', planned.join(',')];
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

describe('a frame several parts are built on', () => {
	const own = {
		row: 'slot:children',
		check: 'slot',
		expected: 'a frame shows only what it is passed'
	};

	test('a frame that paints the crop it was cut from and drops what it is passed cannot pass', async () => {
		// Run 112: the whole Progress card was painted into Card frame; with no rows it passed.
		const painted = await cardFrame('frame-painted', { painted: true });
		expect(painted.exit).toBe(1);
		expect(painted.failures).toMatchObject([
			{
				row: 'slot:children',
				check: 'slot',
				expected:
					'the part passed as `children` (Progress card, Tracking card, Agents card) is visible to a person'
			},
			{ ...own, seen: 'its own text "Progress", "5 of 12"' }
		]);
	}, 120_000);

	test('a frame shows what it is passed and no text of its own', async () => {
		const kept = await cardFrame('frame-kept');
		expect(kept).toMatchObject({ exit: 0, failures: [] });
		expect(kept.shots).toContain('frame-kept.slot-1440x900.png');
		const titled = await cardFrame('frame-titled', { titled: true });
		expect(titled.exit).toBe(1);
		expect(titled.failures).toMatchObject([{ ...own, seen: 'its own text "Progress"' }]);
	}, 180_000);
});

describe('a part whose crop shows no text', () => {
	/** The fixture Progress bar, on the real part cropped at the bar alone: no rows. */
	const progressBar = (stem: string, wrong: Record<string, boolean> = {}) =>
		judged(['Progress bar', 'shared-primitives/ProgressBar.svelte', 'component'], stem, {
			...{ done: 5, total: 12 },
			...wrong
		});

	test('a bar that draws a caption of its own cannot pass', async () => {
		// Run 113: Progress bar drew "5 of 12 done"; with no rows it passed, and the Progress card
		// built on it failed four rounds on a fixed word it could not edit.
		const labelled = await progressBar('bar-labelled', { labelled: true });
		expect(labelled.exit).toBe(1);
		expect(labelled.failures).toMatchObject([
			{
				...{ row: 'Progress bar', check: 'example', viewport: '1440x900' },
				expected:
					'no text: the crop shows none, so a label belongs to the part that composes this one',
				seen: 'its own text "5 of 12 done"'
			}
		]);
	}, 120_000);

	test('a bar named only for assistive technology shows no text and passes', async () => {
		expect(await progressBar('bar-plain')).toMatchObject({ exit: 0, failures: [] });
	}, 120_000);
});

describe('rows the design draws side by side, or at the right end of the part', () => {
	const folder = 'shared-primitives';
	const due = { label: 'Due', detail: 'On Reminders and the calendar', value: 'Sat 5 Dec, 10:00' };
	const rows = [
		{ label: 'Show on Home', detail: 'Progress in the Lists card on Home', checked: true },
		{ label: 'Reminder', detail: 'In Hub and on iPhone', value: 'Fri 4 Dec, 18:00' }
	];
	/** The fixture Settings list, on the real part: a row with a switch and a row with a value. */
	const settingsList = (stem: string, wrong: Record<string, boolean> = {}) =>
		judged(['Settings list', `${folder}/SettingsList.svelte`, 'component'], stem, {
			rows,
			...wrong
		});
	/** The fixture Label and value pair, on the real part cropped at the Due row. */
	const pair = (stem: string, wrong: Record<string, boolean> = {}) =>
		judged(['Label and value pair', `${folder}/LabelAndValuePair.svelte`, 'component'], stem, {
			...due,
			...wrong
		});
	const beside = { check: 'beside', viewport: '1440x900' };
	const oneLine = 'left of switch "Show on Home", on one line as the design has them';

	test('a switch drawn under its label cannot pass: the design has them on one line', async () => {
		// Run 113: Settings list drew the switch under "Show on Home"; every row was seen, so it passed.
		const below = await settingsList('switch-below', { switchBelow: true });
		expect(below.exit).toBe(1);
		expect(below.failures).toMatchObject([
			{ ...beside, row: 'e214|e216', expected: `"Show on Home" ${oneLine}` },
			{ ...beside, row: 'e215|e216', expected: `"Progress in the Lists card on Home" ${oneLine}` }
		]);
		expect(await settingsList('switch-beside')).toMatchObject({ exit: 0, failures: [] });
	}, 180_000);

	test('a value that follows its label, short of the right end, cannot pass', async () => {
		const near = await pair('value-near', { valueNear: true });
		expect(near.exit).toBe(1);
		expect(near.failures).toMatchObject([
			{
				...beside,
				row: 'e221',
				expected: '"Sat 5 Dec, 10:00" at the right end, as the design has it'
			}
		]);
		expect(await pair('value-end')).toMatchObject({ exit: 0, failures: [] });
	}, 180_000);
});
