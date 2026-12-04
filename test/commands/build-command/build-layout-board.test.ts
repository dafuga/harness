import { describe, expect, test } from 'vitest';
import {
	layoutPlanPart,
	withLayoutParts
} from '../../../src/commands/development-tooling/build-command/buildLayoutPlan';
import { partFacts } from '../../../src/commands/development-tooling/build-command/buildPartFacts';
import { withDesignLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { shellGeometry } from './buildLayoutFixture';
import { buildPlanFixture } from './buildTaskFixture';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
// The row as the plan publishes it: its element is numbered in the phone artboard's own tree.
const viewport = { width: 390, height: 844 };
const artboard = 'designs/hub-drawn-pages/HomePhone.html';
const row = {
	...{ id: 'PhoneTabBar', layoutRole: 'phone-tab-bar', kind: 'layout', name: 'Phone tab bar' },
	...{ description: 'Shared bottom tab bar for phone screens.', usedBy: ['HubListsPage'] },
	...{ decision: 'new', designMatch: null, source: null, elementId: 'e4', backdrop: false },
	...{ rect: box(0, 763, 390, 81), viewport, artboard, artboardIndex: 1, slot: null },
	image: 'layout-1.png'
};
const phone = (id: string, rect: ReturnType<typeof box>, text = '') => ({
	...{ ...shellGeometry.elements[0], id, parent: text ? 'e4' : '-', rect, text },
	tag: text ? 'span' : 'nav'
});
const tree = (bar = row.rect) => [
	phone('e4', bar),
	phone('e5', box(24, 790, 40, 20), 'Home'),
	phone('e6', box(120, 790, 40, 20), 'Tasks')
];
const plan = withLayoutParts(
	{ ...buildPlanFixture(), layout: [layoutPlanPart.parse(row)] },
	shellGeometry
);
const visual = [{ name: 'Phone tab bar', elementIds: ['e4'] }];
const input = { ...plan, visual, elements: shellGeometry.elements };
const bar = (rows: ReturnType<typeof buildPartRows>) =>
	rows.parts.find((part) => part.part === 'Phone tab bar')!;
const looked = (board: object) =>
	bar(withDesignLooks(buildPartRows(input), { ...input, boards: [board] } as never, design));
const design = { looks: new Map(), moved: [] };

describe('a layout part drawn on another artboard than the desktop one', () => {
	test('its row keeps where the plan measured it, and the desktop tree gives it no row', () => {
		expect(layoutPlanPart.parse(row)).toMatchObject({ rect: row.rect, artboard, artboardIndex: 1 });
		// e4 is the page's heading in the desktop tree: no row or box of the bar is read there.
		const read = bar(buildPartRows(input));
		expect(read).toMatchObject({ part: 'Phone tab bar', box: row.rect, rows: [], view: viewport });
		expect(read.shell).toBeUndefined();
	});

	test("its rows and look are read from its own artboard's tree, at its own size", () => {
		const board = { index: 1, file: 'artboard-1.html', viewport, elements: tree() };
		const read = looked({ ...board, looks: new Map() });
		expect(read.rows.map((found) => `${found.id} ${found.value}`)).toEqual(['e5 Home', 'e6 Tasks']);
		expect(read).toMatchObject({
			...{ box: row.rect, view: viewport },
			board: { html: 'artboard-1.html', viewport }
		});
		expect(read.unread).toBeUndefined();
		expect(partFacts('layout', read).join('\n')).toContain(
			`Drawn on another artboard than the desktop one: judged at 390x844, against artboard-1.html.`
		);
	});

	test('an element its artboard draws elsewhere, or an artboard not read, leaves it unread', () => {
		const moved = { index: 1, file: 'artboard-1.html', viewport, looks: new Map() };
		expect(looked({ ...moved, elements: tree(box(0, 700, 390, 81)) }).unread).toEqual({
			...{ ids: ['e4'], crop: true },
			why: 'e4 is at 0,763 390x81 in the plan and at 0,700 390x81 in artboard-1.html as it renders now'
		});
		expect(looked({ index: 1, reason: 'the design has no artboard 1' }).unread).toEqual({
			...{ ids: ['e4'], crop: true },
			why: 'its artboard was not read: the design has no artboard 1'
		});
	});
});
