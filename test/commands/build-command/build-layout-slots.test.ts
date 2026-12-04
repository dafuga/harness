import { describe, expect, test } from 'vitest';
import { withLayoutParts } from '../../../src/commands/development-tooling/build-command/buildLayoutPlan';
import { partFacts } from '../../../src/commands/development-tooling/build-command/buildPartFacts';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { partRegions } from '../../../src/commands/development-tooling/build-command/buildPartSlots';
import { sheetVerdict } from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { buildTaskBrief } from '../../../src/commands/development-tooling/build-command/buildTaskBrief';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { withPhone } from '../../../src/commands/development-tooling/build-command/designPhone';
import type { PlanPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutPlanFixture, layoutRow, shellGeometry, shellRows } from './buildLayoutFixture';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
/** The Lists plan with the shell's layout rows, read with the plan's own design tree. */
const read = (more: Record<string, Partial<PlanPart>> = {}, rows = shellRows(more)) =>
	withLayoutParts({ ...buildPlanFixture(), layout: rows }, shellGeometry);
const slotOf = (plan: ReturnType<typeof read>, name: string) => {
	const { slot, slotFrom } = plan.shared.find((part) => part.name === name)!;
	return { slot, slotFrom };
};
const roots = { Sidebar: ['e2'], 'Dialog frame': ['e10'], 'Page header': ['e11'] };
/** The rows the contract stage fixes for that plan, from its crops' roots and its tree. */
function fixed(plan = read()) {
	const visual = Object.entries(roots).map(([name, elementIds]) => ({ name, elementIds }));
	const input = { ...plan, visual, elements: shellGeometry.elements };
	const rows = buildPartRows(input);
	return { input, rows, part: (name: string) => rows.parts.find((row) => row.part === name)! };
}

describe('the content slot of a shared layout part', () => {
	test("a plan without slots has each derived from its design tree, by the part's role", () => {
		const plan = read();
		// Beside the sidebar: what is left of the shell around it, as tall as that shell is drawn.
		expect(slotOf(plan, 'Sidebar')).toEqual({
			slot: { name: 'page-content', ...box(220, 0, 1220, 898) },
			slotFrom: 'derived'
		});
		// Inside the frame, below the page header that sits in it.
		expect(slotOf(plan, 'Dialog frame')).toEqual({
			slot: { name: 'dialog-body', ...box(921, 89, 519, 871) },
			slotFrom: 'derived'
		});
		expect(slotOf(plan, 'Page header')).toEqual({ slot: undefined, slotFrom: undefined });
		// The header above the frame's slot is the frame's to compose, not the page's beside it.
		const header = plan.shared.find((part) => part.name === 'Page header')!;
		expect(header.usedBy).toEqual(['Dialog frame']);
	});

	test("a slot the plan gives is taken as it is, and `null` is the plan's word for none", () => {
		const given = { name: 'page-content' as const, ...box(224, 0, 1216, 960) };
		const plan = read({ Sidebar: { slot: given }, DialogFrame: { slot: null } });
		expect(slotOf(plan, 'Sidebar')).toEqual({ slot: given, slotFrom: 'plan' });
		expect(slotOf(plan, 'Dialog frame')).toEqual({ slot: undefined, slotFrom: 'plan' });
		// A frame without a slot composes nothing: the header stays the page's.
		const header = plan.shared.find((part) => part.name === 'Page header')!;
		expect(header.usedBy).toEqual(['HubListsPage']);
	});

	test('a phone tab bar leaves the area above it open, at the size its row gives', () => {
		const viewport = { width: 390, height: 844 };
		const bar = layoutRow('PhoneTabBar', 'Phone tab bar', { elementId: 'e20', viewport });
		const bar20 = { ...shellGeometry.elements[0], id: 'e20', rect: box(0, 788, 390, 56) };
		const elements = [...shellGeometry.elements, bar20];
		const plan = withLayoutParts(
			{ ...buildPlanFixture(), layout: [bar] },
			{ ...shellGeometry, elements }
		);
		expect(slotOf(plan, 'Phone tab bar')).toEqual({
			slot: { name: 'page-content', ...box(0, 0, 390, 788) },
			slotFrom: 'derived'
		});
		const visual = [{ name: 'Phone tab bar', elementIds: ['e20'] }];
		const rows = buildPartRows({ ...plan, visual, elements });
		expect(rows.parts.find((row) => row.part === 'Phone tab bar')).toMatchObject({
			view: viewport
		});
	});

	test('a tab bar whose row gives no size is judged at the size of the phone artboard', () => {
		const bar = { part: 'Phone tab bar', phoneOnly: true as const, rows: [] };
		const phone = { width: 390, height: 844, sight: { texts: [], controls: [] } };
		const sized = withPhone({ parts: [bar], page: [] }, [], phone);
		expect(sized.parts[0]).toMatchObject({ view: { width: 390, height: 844 } });
	});
});

describe('the rows and facts of a layout part with a slot', () => {
	test('what the design draws in the slot is no row of the layout, and its users are told', () => {
		const { part, input } = fixed();
		const derived = { from: 'derived' };
		expect(part('Dialog frame')).toMatchObject({
			shell: { name: 'dialog-body', box: box(921, 89, 519, 871), ...derived },
			rows: [{ id: 'e12', kind: 'text', value: 'Scheduled' }]
		});
		expect(part('Sidebar').shell).toEqual({
			...{ name: 'page-content', box: box(220, 0, 1220, 898) },
			...derived
		});
		expect(part('Page header').shell).toBeUndefined();
		expect(part('HubListsPage').inside).toEqual([
			{ layout: 'Sidebar', slot: 'page-content' },
			{ layout: 'Dialog frame', slot: 'dialog-body' }
		]);
		// Its look is read from its own region too: nothing the slot holds.
		const region = partRegions(input)('Dialog frame').map((element) => element.id);
		expect(region).toEqual(['e10', 'e11', 'e12']);
	});

	test('the facts of a layout part say where its slot is and where that came from', () => {
		const frame = fixed().part('Dialog frame');
		expect(partFacts('layout', frame).join('\n')).toContain(
			"Content slot dialog-body: 519x871 px at 921,89 on the artboard, derived from the plan's element tree."
		);
		const given = { name: 'page-content' as const, ...box(224, 0, 1216, 960) };
		const side = fixed(read({ Sidebar: { slot: given } })).part('Sidebar');
		expect(partFacts('layout', side).join('\n')).toContain(
			'Content slot page-content: 1216x960 px at 224,0 on the artboard, given by the plan.'
		);
	});
});

describe('what workers are told of a layout with a slot', () => {
	const plan = read();
	const build = receiptFixture(plan).taskBuild!;
	const named = (name: string) => build.parts.find((part) => part.name === name)!;
	const brief = (name: string) =>
		buildTaskBrief(plan, build, named(name), { landed: {}, rows: fixed(plan).part(name) });

	test('the layout is a shell: it renders its children in the slot and draws no page content', () => {
		const told = brief('Dialog frame');
		expect(told).toContain('{@render children?.()}');
		expect(told).toContain('in the dialog-body slot: 519x871 px at 921,89 on the artboard');
		expect(told).toContain('Draw no page content yourself');
		// The slot is part of its contract: the hash of the task covers it.
		const judge = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
		const rows = fixed(plan).part('Dialog frame');
		const task = buildTaskInput(plan, build, named('Dialog frame'), { module: 'm', rows, judge });
		expect(task.wantedContract.inputs).toContainEqual(
			expect.objectContaining({ name: 'slot dialog-body', type: 'Snippet', required: false })
		);
	});

	test('a part that uses the layout is told it is rendered inside it', () => {
		const told = brief('HubListsPage');
		expect(told).toContain('between its <DialogFrame> and </DialogFrame> tags');
		expect(told).toContain('between its <Sidebar> and </Sidebar> tags');
		expect(told).toContain('its dialog-body slot');
	});

	test('no brief of a plan with a top bar names it', () => {
		const withBar = withLayoutParts(layoutPlanFixture());
		const made = receiptFixture(withBar).taskBuild!;
		const briefs = made.parts.map((part) => buildTaskBrief(withBar, made, part, { landed: {} }));
		expect(briefs.join('\n')).not.toMatch(/top ?bar/i);
		expect(briefs).toHaveLength(9);
	});
});

describe('the sheet of a layout part with a slot', () => {
	test('its built picture is the layout with the dashed placeholder, not its own region alone', () => {
		const report = {
			...{ part: 'Sidebar', kind: 'component', verdict: 'pass', failures: [], notes: [] },
			shell: { name: 'page-content', from: 'derived' },
			screenshots: ['/t/layout-0.example-1440x960.png', '/t/layout-0.built-224x898.png'],
			picture: { built: '/t/layout-0.built-224x898.png', difference: 0 }
		};
		expect(sheetVerdict(report)).toMatchObject({ built: '/t/layout-0.example-1440x960.png' });
		const plain = { ...report, shell: undefined };
		expect(sheetVerdict(plain)).toMatchObject({ built: '/t/layout-0.built-224x898.png' });
	});
});
