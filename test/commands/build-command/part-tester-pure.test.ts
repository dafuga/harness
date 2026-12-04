import { describe, expect, test } from 'vitest';
import { orderFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partOrder';
import {
	partReportLines,
	partReportSummary
} from '../../../src/commands/development-tooling/build-command/part-tester/partReport';
import { composeFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partUses';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	propLeaves,
	swapProps
} from '../../../src/commands/development-tooling/build-command/part-tester/swapProps';

const example = {
	title: 'To do',
	count: 7,
	tone: 'ok',
	open: true,
	items: [
		{ name: 'Oat milk', note: 'Family added · 18:36', isNew: true },
		{ name: 'Lemons', note: '', isNew: false }
	]
};

describe('swapping example props for markers', () => {
	test('every text and number is a leaf with the path that reaches it', () => {
		expect(propLeaves(example).map((leaf) => leaf.path)).toEqual([
			...['example.title', 'example.count', 'example.tone'],
			...['example.items[0].name', 'example.items[0].note', 'example.items[1].name']
		]);
	});

	test('shown values get markers and example actions are removed for the swap render', () => {
		const shown = new Set(['example.title', 'example.count', 'example.items[1].name']);
		const actions = () => 'Example action';
		const { props, markers } = swapProps({ ...example, actions }, shown);
		expect(markers.map((row) => [row.path, row.value])).toEqual([
			['example.title', 'To do'],
			['example.count', '7'],
			['example.items[1].name', 'Lemons']
		]);
		expect(new Set(markers.map((row) => row.marker)).size).toBe(3);
		expect(props).toMatchObject({ tone: 'ok', open: true, items: [{ name: 'Oat milk' }, {}] });
		expect(typeof props.count).toBe('number');
		expect(props.count).not.toBe(7);
		expect(props.title).toBe(markers[0].marker);
		expect(props.actions).not.toBe(actions);
		expect(props.actions).toEqual(expect.any(Function));
		expect((props.actions as () => unknown)()).toBeUndefined();
	});

	test('a number marker never repeats a value the example already holds', () => {
		const { markers } = swapProps({ a: 211, b: 212, c: 5 }, new Set(['example.c']));
		expect(markers[0].marker).toBe('213');
	});
});

const row = (id: string, value: string, y: number, x = 0) => ({
	...{ id, kind: 'text' as const, value },
	box: { x, y, width: 100, height: 20 }
});
const seen = (top: number, count = 1) => ({
	...{ ok: true, seen: 'visible', count },
	edges: [0, top, 100, top + 20] as [number, number, number, number]
});

describe('top-to-bottom order against the design', () => {
	const rows = [row('e1', 'To do', 0), row('e2', 'Oat milk', 40), row('e3', 'Aside', 40, 500)];

	test('rows in one design column must keep their order', () => {
		expect(orderFailures(rows, [seen(0), seen(40), seen(0)], '1440x900')).toEqual([]);
		const [failure, ...rest] = orderFailures(rows, [seen(90), seen(40), seen(0)], '1440x900');
		expect(rest).toEqual([]);
		expect(failure).toMatchObject({
			row: 'e1>e2',
			check: 'order',
			expected: '"To do" above "Oat milk", as the design has them',
			seen: '"To do" at y 100, "Oat milk" at y 50'
		});
	});

	test('a row shown twice, or not shown, takes no part: it could stand in for another', () => {
		expect(orderFailures(rows, [seen(90, 2), seen(40), seen(0)], '1440x900')).toEqual([]);
		const hidden = { ...seen(90), ok: false };
		expect(orderFailures(rows, [hidden, seen(40), seen(0)], '1440x900')).toEqual([]);
	});
});

describe('the verdict as a retry reads it', () => {
	const failure = (index: number) => ({
		...{ row: `e${index}`, check: 'example' as const, viewport: '1440x900' },
		...{ expected: `text "Row ${index}" visible to a person`, seen: 'not in the page' }
	});
	const report: PartReport = {
		...{ part: 'Item row', kind: 'component', target: 'ItemRow.svelte', verdict: 'fail' },
		...{ rows: 40, failures: Array.from({ length: 30 }, (_, index) => failure(index)) },
		...{ notes: [], screenshots: [] }
	};

	test('each failed row is what was expected and what was seen, and the list stays short', () => {
		const lines = partReportLines(report, '/out/shared-8.json');
		expect(lines[0]).toBe('PART TESTER FAIL: Item row (30 failed checks on 40 rows)');
		expect(lines[1]).toBe(
			'- e0 [example 1440x900] expected: text "Row 0" visible to a person; seen: not in the page'
		);
		expect(lines).toContain('- and 16 more in /out/shared-8.json');
		expect(lines.join('\n').length).toBeLessThan(5000);
		expect(lines.at(-1)).toContain('cannot be changed: change the part');
	});

	test('the receipt gets the first failed row and how many more there are', () => {
		expect(partReportSummary(report)).toBe(
			'e0 expected text "Row 0" visible to a person; seen not in the page (+29 more)'
		);
		expect(partReportSummary({ ...report, verdict: 'pass', failures: [] })).toBe('40 rows seen');
	});

	test('a look that was not read is a failed check the worker is told they cannot fix', () => {
		// Build #1 (HubScheduledDialog, plan run-Gg8bGp): "look not judged" was a note on a pass.
		const head =
			"the design's look could not be read for 2 of this part's design elements (e4, e5)";
		const unread = {
			...{ row: 'e4', check: 'look' as const, viewport: '1440x900' },
			expected:
				"the design's look read by script for every design element of this part; when it was not, that is a plan/contract defect the worker cannot fix: re-plan the page",
			seen: `${head}: e4 is at 945,22 164x26 in the plan and at 12,18 195x24 in the approved artboard as it renders now`
		};
		const cure = 'a plan/contract defect the worker cannot fix: re-plan the page';
		expect(partReportSummary({ ...report, failures: [unread] })).toBe(`${head}; ${cure}`);
		expect(partReportSummary({ ...report, failures: [unread, ...report.failures] })).toBe(
			`${head}; ${cure} (+30 more)`
		);
		const none =
			"the design's look could not be read for any element of this part: No approved design is available for HubListDetailPage";
		expect(partReportSummary({ ...report, failures: [{ ...unread, seen: none }] })).toBe(
			`${none}; ${cure}`
		);
		const lines = partReportLines({ ...report, failures: [unread] });
		expect(lines[0]).toBe('PART TESTER FAIL: Item row (1 failed check on 40 rows)');
		expect(lines[1]).toContain(`- e4 [look 1440x900] expected: ${unread.expected}; seen: ${head}`);
		expect(lines.at(-1)).toBe(
			"The design's look was not read for this part: no change to the part can make it pass. Stop and report this plan defect; the page must be planned again."
		);
	});
});

describe('a part is built from the parts the plan gives it', () => {
	const folder = 'packages/hub/src/components';
	const target = `${folder}/shared-primitives/ItemRow.svelte`;
	const tick = `${folder}/shared-primitives/TickCheckbox.svelte`;
	const badge = `${folder}/shared-primitives/NewBadge.svelte`;
	const frame = `${folder}/explorer-kit/CardFrame.svelte`;
	const built = (script: string, markup: string) =>
		`<script module lang="ts">export const example = { name: 'Milk' };</script>\n<script lang="ts">\n${script}\n</script>\n${markup}\n`;
	const composed = built(
		[
			"import TickCheckbox, {\n\texample as tickExample\n} from './TickCheckbox.svelte';",
			"import NewBadge from './NewBadge.svelte';",
			"import CardFrame from '$components/explorer-kit/CardFrame.svelte';"
		].join('\n'),
		'<CardFrame>{#snippet body()}<TickCheckbox {...tickExample} /><NewBadge label="New" />{/snippet}</CardFrame>'
	);

	test('every planned part imported and rendered as a tag passes', () => {
		expect(composeFailures(composed, target, [tick, badge, frame])).toEqual([]);
		expect(composeFailures(built('', '<input type="checkbox" />'), target, [])).toEqual([]);
	});

	test('a planned part drawn again inline fails, named by its file', () => {
		const inline = built('', '<input type="checkbox" /><span class="badge">New</span>');
		expect(composeFailures(inline, target, [tick, badge])).toEqual([
			{
				...{ row: tick, check: 'compose', viewport: 'source' },
				expected: 'TickCheckbox.svelte is imported and rendered: the plan builds this part from it',
				seen: 'no import of it: drawn again inline or left out'
			},
			{
				...{ row: badge, check: 'compose', viewport: 'source' },
				expected: 'NewBadge.svelte is imported and rendered: the plan builds this part from it',
				seen: 'no import of it: drawn again inline or left out'
			}
		]);
	});

	test('an import alone is not use: the tag must be in the markup, outside comments', () => {
		const unused = built(
			"import TickCheckbox from './TickCheckbox.svelte';",
			'<!-- <TickCheckbox /> --><input type="checkbox" />'
		);
		expect(composeFailures(unused, target, [tick]).map((failure) => failure.seen)).toEqual([
			'imported as TickCheckbox but never rendered'
		]);
	});

	test('a file of the same name in another folder is a different part', () => {
		const other = built("import NewBadge from '../other/NewBadge.svelte';", '<NewBadge />');
		expect(composeFailures(other, target, [badge])).toHaveLength(1);
	});
});
