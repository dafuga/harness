import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

export const line = ([x, y]: number[], [toX, toY]: number[], steps = 8) =>
	Array.from({ length: steps + 1 }, (_, at) => [
		Math.round(x + ((toX - x) * at) / steps),
		Math.round(y + ((toY - y) * at) / steps)
	]).flat();

export const square = [
	...line([0, 0], [100, 0]),
	...line([100, 0], [100, 100]),
	...line([100, 100], [0, 100]),
	...line([0, 100], [0, 0])
];
export const triangle = [
	...line([50, 0], [100, 100]),
	...line([100, 100], [0, 100]),
	...line([0, 100], [50, 0])
];
export const diagonal = [...line([0, 0], [100, 100], 16)];
export const cross = [...line([0, 0], [100, 100]), ...line([100, 0], [0, 100])];
export const diamond = [
	...line([50, 0], [100, 50]),
	...line([100, 50], [50, 100]),
	...line([50, 100], [0, 50]),
	...line([0, 50], [50, 0])
];
export const ring = Array.from({ length: 32 }, (_, at) => [
	Math.round(50 + 50 * Math.cos((at / 32) * 2 * Math.PI)),
	Math.round(50 + 50 * Math.sin((at / 32) * 2 * Math.PI))
]).flat();

export const sidebarDesignIcons = [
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

export function mockJudgeTools(config: {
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

const navLabels = [
	['e2', 'Harness Hub'],
	['e5', 'Home'],
	['e8', 'Tasks 3'],
	['e13', 'Reminders 2'],
	['e17', 'Agents'],
	['e21', 'Projects'],
	['e24', 'Scheduled'],
	['e28', 'Plans'],
	['e31', 'Settings']
] as const;

export function sidebarJudgeFixture() {
	const box = { x: 0, y: 0, width: 220, height: 960 };
	const navRows = navLabels.map(([id, value]) => ({ id, kind: 'text' as const, value, box }));
	const designIcons = sidebarDesignIcons.map((icon, i) => ({
		...icon,
		box: { x: 22, y: 75 + i * 48, width: 14, height: 14 }
	}));
	const wrong = [...line([0, 20], [100, 80]), ...line([0, 80], [100, 20])];
	const iconAt = (i: number, points: number[]) => ({
		edges: [22, 75 + i * 48, 36, 89 + i * 48] as [number, number, number, number],
		points
	});
	const builtIcons = [
		iconAt(0, wrong),
		iconAt(1, wrong),
		iconAt(2, ring),
		iconAt(3, wrong),
		iconAt(4, diagonal),
		iconAt(5, wrong),
		iconAt(6, wrong),
		iconAt(7, designIcons[7].points)
	];
	const tools = mockJudgeTools({
		example: { brand: 'Harness Hub' },
		examples: { HubRemindersPage: { brand: 'Harness Hub' } },
		texts: navRows.map((r) => r.value),
		built: [0, 0, 1440, 960],
		root: { width: 220, height: 960, background: 'rgb(242,245,250)' },
		icons: builtIcons,
		slot: [220, 0, 1440, 960]
	});
	const input = {
		repo: '.',
		kind: 'component' as const,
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
				from: 'plan' as const
			}
		},
		out: '.',
		stem: 'layout-0',
		pageName: 'HubRemindersPage',
		reused: [{ part: 'HubRemindersPage', rows: navRows }]
	};
	return { input, tools };
}
