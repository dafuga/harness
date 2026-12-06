import { describe, expect, test } from 'vitest';
import { iconLines } from '../../../src/commands/development-tooling/build-command/buildIconBrief';
import { designTree } from '../../../src/commands/development-tooling/build-command/buildDesignTree';
import { partIcons } from '../../../src/commands/development-tooling/build-command/buildPartIcons';
import type { ElementLooks } from '../../../src/commands/development-tooling/build-command/designLook.types';
import { defaultSidebarIcons } from '../../../src/commands/development-tooling/build-command/designSharedShellExtract';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { settleSharedParts } from '../../../src/commands/development-tooling/build-command/settleSharedParts';
import type { SharedPart } from '../../../src/commands/development-tooling/build-command/settleSharedParts.types';
import { remindersPlanFiles } from './hubRemindersFixture';

const line = ([x, y]: number[], [toX, toY]: number[], steps = 8) =>
	Array.from({ length: steps + 1 }, (_, at) => [
		Math.round(x + ((toX - x) * at) / steps),
		Math.round(y + ((toY - y) * at) / steps)
	]).flat();
const square = [
	...line([0, 0], [100, 0]),
	...line([100, 0], [100, 100]),
	...line([100, 100], [0, 100]),
	...line([0, 100], [0, 0])
];
const triangle = [...line([50, 0], [100, 100]), ...line([100, 100], [0, 100]), ...line([0, 100], [50, 0])];
const diagonal = [...line([0, 0], [100, 100], 16)];
const cross = [...line([0, 0], [100, 100]), ...line([100, 0], [0, 100])];
const diamond = [
	...line([50, 0], [100, 50]),
	...line([100, 50], [50, 100]),
	...line([50, 100], [0, 50]),
	...line([0, 50], [50, 0])
];
const ring = Array.from({ length: 32 }, (_, at) => [
	Math.round(50 + 50 * Math.cos((at / 32) * 2 * Math.PI)),
	Math.round(50 + 50 * Math.sin((at / 32) * 2 * Math.PI))
]).flat();

const sidebarDesignIcons = [
	{
		id: 'e6',
		by: 'Home',
		mark: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10H3z"/></svg>',
		points: triangle
	},
	{
		id: 'e9',
		by: 'Tasks 3',
		mark: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>',
		points: square
	},
	{
		id: 'e14',
		by: 'Reminders 2',
		mark: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/></svg>',
		points: ring
	},
	{
		id: 'e18',
		by: 'Agents',
		mark: '<svg viewBox="0 0 24 24"><rect x="4" y="9" width="16" height="11" rx="3"/><path d="M12 4v5"/></svg>',
		points: diamond
	},
	{
		id: 'e22',
		by: 'Projects',
		mark: '<svg viewBox="0 0 24 24"><path d="M3 6h7l2 2h9v11H3z"/></svg>',
		points: diagonal
	},
	{
		id: 'e25',
		by: 'Scheduled',
		mark: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16"/></svg>',
		points: cross
	},
	{
		id: 'e29',
		by: 'Plans',
		mark: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/></svg>',
		points: [...line([0, 0], [100, 0]), ...line([100, 0], [100, 50]), ...line([100, 50], [0, 100])]
	},
	{
		id: 'e32',
		by: 'Settings',
		mark: '<svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2"/><circle cx="15" cy="16" r="2"/></svg>',
		points: [...line([0, 33], [100, 33]), ...line([0, 67], [100, 67])]
	}
];

function mockTools(config: {
	example: Record<string, unknown>;
	examples?: Record<string, Record<string, unknown>>;
	texts: string[];
	built: [number, number, number, number];
	root: Record<string, unknown>;
	contentWidth?: number;
	clippedTexts?: { text: string; fullWidth: number; shownWidth: number }[];
	icons?: { edges: [number, number, number, number]; points: number[]; mark?: string }[];
	slot?: [number, number, number, number];
}): PartTools {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({
			example: config.example,
			examples: config.examples,
			html: (props: Record<string, unknown>) => ({
				head: '',
				body: `<div>${JSON.stringify(props)}</div>`
			})
		}),
		snippet: (html: string) => html,
		styles: async () => ''
	};
	const page = {
		look: async (look: { rows: { value: string }[]; values: string[] }) => ({
			rows: look.rows.map((row) =>
				config.texts.some((t) => t.toLowerCase().includes(row.value.toLowerCase()))
					? { ok: true, seen: 'visible', count: 1, edges: [0, 0, 93, 24] }
					: { ok: false, seen: 'not in the page', count: 0, edges: null }
			),
			values: look.values.map((v) =>
				config.texts.some((t) => t.toLowerCase().includes(v.toLowerCase())) ? 'text' : ''
			),
			built: config.built,
			root: config.root,
			texts: config.texts,
			contentWidth: config.contentWidth,
			clippedTexts: config.clippedTexts,
			icons: config.icons,
			slot: config.slot
		})
	};
	return { renderer, page } as unknown as PartTools;
}

describe('Reminders rebuild run-HrIDzp (nxr4bv): build judge text/width, layout 1:1 icons, icon source, and button naming', () => {
	test('(1a) shared PageTitleHeading showing wrong truncated text ("Harness · Designs" at 184px vs "Reminders" at 93px) must FAIL', async () => {
		const headingBox = { x: 245, y: 18, width: 93, height: 27 };
		const headingRow = { id: 'e38', kind: 'text' as const, value: 'Reminders', box: headingBox };
		const headingStyle = {
			id: 'e38',
			colour: 'rgb(13,26,38)',
			fontSize: 18,
			fontWeight: 600,
			letterSpacing: 0,
			lineHeight: 25.2
		};
		const pageRows = { part: 'HubRemindersPage', rows: [headingRow] };
		const tools = mockTools({
			example: { label: 'Harness · Designs' },
			texts: ['Harness · Designs'],
			built: [0, 0, 93, 24],
			root: { colour: 'rgb(13,26,38)', fontSize: 18, fontWeight: 700, letterSpacing: 0, lineHeight: 24 },
			contentWidth: 184,
			clippedTexts: [{ text: 'Harness · Designs', fullWidth: 184, shownWidth: 93 }]
		});

		const report = await judgePart(
			{
				repo: '.',
				kind: 'component',
				layout: false,
				frameSlot: false,
				target: 'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
				rows: {
					part: 'PageTitleHeading',
					box: headingBox,
					style: headingStyle,
					rows: [headingRow]
				},
				out: '.',
				stem: 'shared-0',
				pageName: 'HubRemindersPage',
				reused: [pageRows]
			},
			tools
		);

		expect(report.verdict).toBe('fail');
		expect(report.failures.some((f) => f.row === 'e38' && f.check === 'example')).toBe(true);
		expect(report.failures.some((f) => f.seen.includes('Harness · Designs'))).toBe(true);
		expect(
			report.failures.some((f) => /width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`))
		).toBe(true);
	});

	test('(1b) component whose text overflows or exceeds design width must FAIL even when text string matches', async () => {
		const headingBox = { x: 245, y: 18, width: 93, height: 27 };
		const headingRow = { id: 'e38', kind: 'text' as const, value: 'Reminders', box: headingBox };
		const tools = mockTools({
			example: { label: 'Reminders' },
			texts: ['Reminders'],
			built: [0, 0, 93, 24],
			root: { colour: 'rgb(13,26,38)', fontSize: 18, fontWeight: 600 },
			contentWidth: 184,
			clippedTexts: [{ text: 'Reminders', fullWidth: 184, shownWidth: 93 }]
		});

		const report = await judgePart(
			{
				repo: '.',
				kind: 'component',
				layout: false,
				frameSlot: false,
				target: 'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
				rows: {
					part: 'PageTitleHeading',
					box: headingBox,
					rows: [headingRow]
				},
				out: '.',
				stem: 'shared-0',
				pageName: 'HubRemindersPage'
			},
			tools
		);

		expect(report.verdict).toBe('fail');
		expect(
			report.failures.some((f) => /width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`))
		).toBe(true);
	});

	test('(2a) shared Sidebar layout part must be judged at 1:1 for icon glyphs and FAIL when 5 nav icons differ', async () => {
		const box = { x: 0, y: 0, width: 220, height: 960 };
		const navRows = [
			{ id: 'e2', kind: 'text' as const, value: 'Harness Hub', box },
			{ id: 'e5', kind: 'text' as const, value: 'Home', box },
			{ id: 'e8', kind: 'text' as const, value: 'Tasks 3', box },
			{ id: 'e13', kind: 'text' as const, value: 'Reminders 2', box },
			{ id: 'e17', kind: 'text' as const, value: 'Agents', box },
			{ id: 'e21', kind: 'text' as const, value: 'Projects', box },
			{ id: 'e24', kind: 'text' as const, value: 'Scheduled', box },
			{ id: 'e28', kind: 'text' as const, value: 'Plans', box },
			{ id: 'e31', kind: 'text' as const, value: 'Settings', box }
		];
		const designIcons = sidebarDesignIcons.map((icon, i) => ({
			...icon,
			box: { x: 22, y: 75 + i * 48, width: 14, height: 14 }
		}));
		// Only Reminders (ring), Projects (diagonal), Settings match; the other 5 draw different outlines.
		const wrongShape = [...line([0, 20], [100, 80]), ...line([0, 80], [100, 20])];
		const builtIcons = [
			{ edges: [22, 75, 36, 89] as [number, number, number, number], points: wrongShape, mark: '<svg viewBox="0 0 14 14"><rect width="14" height="14" rx="4"/></svg>' },
			{ edges: [22, 123, 36, 137] as [number, number, number, number], points: wrongShape, mark: '<svg viewBox="0 0 16 16"><path d="M4 2.5h5.2L12.5 5.8v7.7H4z"/></svg>' },
			{ edges: [22, 171, 36, 185] as [number, number, number, number], points: ring },
			{ edges: [22, 219, 36, 233] as [number, number, number, number], points: wrongShape },
			{ edges: [22, 267, 36, 281] as [number, number, number, number], points: diagonal },
			{ edges: [22, 315, 36, 329] as [number, number, number, number], points: wrongShape },
			{ edges: [22, 363, 36, 377] as [number, number, number, number], points: wrongShape },
			{ edges: [22, 910, 36, 924] as [number, number, number, number], points: designIcons[7].points }
		];
		const tools = mockTools({
			example: { brand: 'Harness Hub' },
			examples: { HubRemindersPage: { brand: 'Harness Hub' } },
			texts: navRows.map((r) => r.value),
			built: [0, 0, 1440, 960],
			root: { width: 220, height: 960, background: 'rgb(242,245,250)' },
			icons: builtIcons,
			slot: [220, 0, 1440, 960]
		});

		const report = await judgePart(
			{
				repo: '.',
				kind: 'component',
				layout: true,
				frameSlot: true,
				target: 'packages/hub/src/components/shared-primitives/Sidebar.svelte',
				rows: {
					part: 'Sidebar',
					box,
					rows: navRows,
					icons: designIcons,
					shell: {
						name: 'page-content',
						box: { x: 220, y: 0, width: 1220, height: 960 },
						from: 'plan'
					}
				},
				out: '.',
				stem: 'layout-0',
				pageName: 'HubRemindersPage',
				reused: [{ part: 'HubRemindersPage', rows: navRows }]
			},
			tools
		);

		expect(report.verdict).toBe('fail');
		const iconFails = report.failures.filter((f) => f.check === 'look');
		expect(iconFails.length).toBeGreaterThanOrEqual(5);
		expect(iconFails.map((f) => f.row)).toEqual(
			expect.arrayContaining(['e6', 'e9', 'e18', 'e25', 'e29'])
		);
	});

	test('(2b) plan records canonical icon names from the one icon source shared by design drawer and build brief', () => {
		const { elements } = remindersPlanFiles();
		const tree = designTree(elements);
		const looks: ElementLooks = new Map();
		for (const icon of sidebarDesignIcons) {
			looks.set(icon.id, {
				struck: false,
				border: 'none',
				surface: false,
				icon: { points: icon.points, mark: icon.mark, size: { width: 14, height: 14 } }
			});
		}
		const sidebarRegion = tree.under('e1');
		const planned = partIcons(sidebarRegion, {
			looks,
			tree,
			roots: ['e1'],
			rows: new Set()
		});
		const expectedNames = [
			'home',
			'tasks',
			'reminders',
			'agents',
			'projects',
			'scheduled',
			'plans',
			'settings'
		];
		expect(planned.map((icon) => (icon as { name?: string }).name)).toEqual(expectedNames);

		const briefLines = iconLines(planned);
		expect(briefLines.some((l) => l.includes('home') && /hubIcons/i.test(l))).toBe(true);

		expect(defaultSidebarIcons.map((svg) => /data-icon="([^"]+)"/.exec(svg)?.[1])).toEqual(
			expectedNames
		);
	});

	test('(3) settleSharedParts normalizes label-named buttons (NewReminderButton, ReminderRowActionButton) to style-based ActionButton/IconButton variants', () => {
		const { plan } = remindersPlanFiles();
		const shared: SharedPart[] = plan.shared.map((part) => ({
			name: part.name,
			description: part.description,
			usedBy: [...part.usedBy],
			decision: (part.decision as SharedPart['decision']) ?? 'new',
			library: part.library ?? ''
		}));
		const owners = [
			plan.name,
			...(plan.layout ?? []).map((l) => l.name),
			...plan.main.map((m) => m.name)
		];
		const settled = settleSharedParts(shared, owners, ['PageTitleHeading', 'StatusChip', 'SectionHeading', 'NewPlanButton', 'ItemList']);
		const names = settled.components.map((c) => c.name);

		expect(names).not.toContain('NewReminderButton');
		expect(names).not.toContain('ReminderRowActionButton');
		expect(names).toContain('ActionButton');
		expect(names).toContain('IconButton');
		const actionBtn = settled.components.find((c) => c.name === 'ActionButton')!;
		expect(actionBtn.usedBy).toContain('Reminders toolbar');
		expect(actionBtn.description).toMatch(/New reminder/i);
		const iconBtn = settled.components.find((c) => c.name === 'IconButton')!;
		expect(iconBtn.usedBy).toContain('ReminderRow');
		expect(names).toEqual(
			expect.arrayContaining(['PageTitleHeading', 'StatusChip', 'SectionHeading', 'ReminderList', 'ReminderRow'])
		);
	});
});
