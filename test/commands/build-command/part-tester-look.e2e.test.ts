import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	fixRealRows,
	fixtureCheckArgv,
	partTesterWorkspace,
	realLookRows,
	realPlanFolder
} from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const folder = 'shared-primitives';
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The fixture parts, each on the real part whose rows and look facts the build fixed. */
const parts = {
	done: {
		part: ['Completed items', `${folder}/DoneItems.svelte`, 'section'],
		props: {
			...{ heading: 'Done', count: 5, clearLabel: 'Clear done', moreLabel: 'Show 3 more' },
			items: [{ name: 'Bread' }, { name: 'Eggs' }]
		}
	},
	agents: {
		part: ['Agents card', `${folder}/AgentsCard.svelte`, 'component'],
		props: {
			heading: 'Agents that can add',
			agents: [
				{ name: 'Family', initials: 'FA', removeLabel: 'Remove Family' },
				{ name: 'Chores', initials: 'CH', removeLabel: 'Remove Chores' }
			],
			addLabel: 'Add an agent',
			hint: 'They add items and tick the ones they finish. Only you rename, reorder or delete.'
		}
	},
	bar: {
		part: ['Progress bar', `${folder}/ProgressBar.svelte`, 'component'],
		props: { done: 5, total: 12 }
	},
	card: {
		part: ['Progress card', `${folder}/ProgressCard.svelte`, 'component'],
		props: {
			...{ title: 'Progress', figure: '5 of 12', unit: 'done', share: 0.42 },
			status: '7 left · last change 18:36 by Family'
		}
	},
	toggle: {
		part: ['Toggle switch', `${folder}/ToggleSwitch.svelte`, 'component'],
		props: { label: 'Show on Home', checked: true }
	}
};

/** A fixture part judged on the fixed rows of its plan part; `wrong` asks for the wrong build. */
async function judged(name: keyof typeof parts, stem: string, wrong: object = {}) {
	const { part, props } = parts[name];
	const argv = fixtureCheckArgv(out, part, stem, { ...props, ...wrong });
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures, notes: report.notes };
}
const passed = { exit: 0, failures: [] };
const look = { check: 'look', viewport: '1440x900' };
const asDesigned = 'as the design has it';

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	writeFileSync(join(workspace.root, rows), JSON.stringify(realLookRows()));
});
afterAll(() => workspace?.remove());

describe('the look of a part against the approved artboard', () => {
	test('done items the design strikes through cannot pass unstruck', async () => {
		// Run 113: Bread and Eggs under Done were plain text; no row judged a line through them.
		const plain = await judged('done', 'done-plain', { unstruck: true });
		expect(plain.exit).toBe(1);
		expect(plain.failures).toMatchObject([
			{ ...look, row: 'e181', expected: `"Bread" struck through, ${asDesigned}` },
			{ ...look, row: 'e192', expected: `"Eggs" struck through, ${asDesigned}` }
		]);
		expect(plain.failures[0].seen).toBe('no line through it');
		expect(await judged('done', 'done-struck')).toMatchObject(passed);
	}, 180_000);

	test('a dashed, unfilled chip built as a solid filled button cannot pass', async () => {
		// Run 113: "Add an agent" was a filled primary button; the design has a dashed chip.
		const filled = await judged('agents', 'add-filled', { filledAdd: true });
		expect(filled.exit).toBe(1);
		const add = 'link "Add an agent"';
		expect(filled.failures).toMatchObject([
			{ ...look, row: 'e237', expected: `${add} with a dashed border, ${asDesigned}` },
			{ ...look, row: 'e237', expected: `${add} not filled with a colour, ${asDesigned}` }
		]);
		expect(filled.failures.map((failure) => failure.seen)).toEqual([
			'no border',
			'filled yellow (hue 42)'
		]);
		expect(await judged('agents', 'add-dashed')).toMatchObject(passed);
	}, 180_000);

	test('green the design paints cannot be built in the primary colour', async () => {
		// Run 113: the progress bar and the switch were the primary brown; the design paints green.
		const bar = await judged('bar', 'bar-brown', { brown: true });
		const painted = 'something painted green (hue 163), as the design paints this element';
		expect(bar).toMatchObject({ exit: 1, failures: [{ ...look, row: 'e205', expected: painted }] });
		expect(bar.failures[0].seen).toBe('painted here: yellow (hue 42)');
		const toggle = await judged('toggle', 'toggle-brown', { brown: true });
		const filled = `switch "Show on Home" filled green (hue 163), ${asDesigned}`;
		expect(toggle).toMatchObject({
			exit: 1,
			failures: [{ ...look, row: 'e216', expected: filled }]
		});
		expect(toggle.failures).toHaveLength(1);
		// The design's own light palette is not the Hub's: a hue 5 degrees off is the same green.
		expect(await judged('bar', 'bar-green')).toMatchObject(passed);
		expect(await judged('toggle', 'toggle-green')).toMatchObject(passed);
	}, 240_000);

	test('rows the design draws inside one box cannot be built outside it', async () => {
		// Run 113: the page drew Done outside the To do card; here the figures leave the card.
		const outside = await judged('card', 'card-outside', { outside: true });
		expect(outside.exit).toBe(1);
		expect(outside.failures.map(({ row, check }) => [row, check])).toEqual([
			['e197:e201', 'surface'],
			['e197:e202', 'surface'],
			['e197:e206', 'surface']
		]);
		expect(outside.failures[0]).toMatchObject({
			expected: '"5 of 12" inside the same box as "Progress", as the design draws e197',
			seen: 'drawn outside that box'
		});
		expect(await judged('card', 'card-inside')).toMatchObject(passed);
	}, 180_000);
});

describe('a section at the phone size', () => {
	test('a section wider than the phone cannot pass: a person would scroll sideways', async () => {
		// Run 114: the built page was 399px wide at 390; nothing judged the width of the document.
		const wide = await judged('done', 'done-wide', { wide: true });
		const sideways = { check: 'phone', viewport: '390x844', row: expect.stringContaining(folder) };
		expect(wide).toMatchObject({
			exit: 1,
			failures: [{ ...sideways, expected: 'no sideways scroll at 390px wide' }]
		});
		expect(wide.failures[0].seen).toMatch(/^the page is 4\d\dpx wide: ".+" ends at x 4\d\d$/);
	}, 180_000);
});

describe('a part with the rows of the approved phone artboard', () => {
	test('what the phone artboard shows must be shown at 390 wide, and what it leaves out must not', async () => {
		// Run 114: at 390 wide the page was the desktop stack; no row of the phone artboard was fixed.
		const fixed = realLookRows() as { parts: { part: string }[]; page: object[] };
		const at = (y: number) => ({ x: 16, y, width: 60, height: 20 });
		const phone = {
			...{ width: 390, height: 844, absent: ['e195'] },
			rows: [
				{ id: 'p1', kind: 'text', value: 'Done', box: at(600) },
				{ id: 'p2', kind: 'text', value: 'Bread', box: at(656) },
				{ id: 'p3', kind: 'text', value: '5 of 12 done', box: at(74) }
			]
		};
		const parts = fixed.parts.map((part) =>
			part.part === 'Completed items' ? { ...part, phone } : part
		);
		writeFileSync(join(workspace.root, rows), JSON.stringify({ ...fixed, parts }));
		const stack = await judged('done', 'done-stack');
		writeFileSync(join(workspace.root, rows), JSON.stringify(realLookRows()));
		expect(stack.exit).toBe(1);
		expect(stack.failures.map(({ row, check, viewport }) => [row, check, viewport])).toEqual([
			['p3', 'phone', '390x844'],
			['e195', 'phone', '390x844']
		]);
		expect(stack.failures[0]).toMatchObject({
			expected: '"5 of 12 done" shown at the phone size, as the phone design has it',
			seen: 'not in the page'
		});
		expect(stack.failures[1].expected).toBe(
			'"Show 3 more" not shown at the phone size: the phone design leaves it out'
		);
		expect(stack.notes[0]).toContain('the 3 rows of the approved phone artboard were judged');
	}, 180_000);
});

describe('rows the build fixed without look facts', () => {
	test('an older plan judges no look, and a reason not to read it is noted on every report', async () => {
		fixRealRows(workspace.root);
		const older = await judged('agents', 'older-filled', { filledAdd: true });
		expect(older).toMatchObject({ ...passed, notes: [] });
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8'));
		const reason = 'e83 is at 253,261 738x55 in the plan and at 253,262 738x55 in the artboard';
		writeFileSync(join(workspace.root, rows), JSON.stringify({ ...fixed, look: reason }));
		const noted = await judged('toggle', 'noted-brown', { brown: true });
		expect(noted).toMatchObject({ ...passed, notes: [`look not judged: ${reason}`] });
		// Run 132: elements that moved cost only their own look; the part is judged on the rest.
		const gap = { ids: ['e83'], crop: true, why: reason };
		const real = realLookRows() as { parts: { part: string }[] };
		const parts = real.parts.map((part) =>
			part.part === 'Toggle switch' ? { ...part, unread: gap } : part
		);
		writeFileSync(join(workspace.root, rows), JSON.stringify({ ...real, parts }));
		const kept = await judged('toggle', 'partly-brown', { brown: true });
		expect(kept.exit).toBe(1);
		expect(kept.notes).toEqual([
			`look not judged on 1 of this part's design elements (e83): ${reason}; its own crop is one of them, so the icons, colours, boxes and struck texts of the crop were not read`
		]);
	}, 180_000);
});
