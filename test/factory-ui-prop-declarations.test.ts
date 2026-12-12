import { expect, it } from 'vitest';
import { uiTestRow, uiTestBinding } from './support/factories/uiCodeReply';
import { codeFileInput } from '../src/commands/development-tooling/factory-command/factoryRunUiFiles';
import { designPrompt } from '../src/commands/development-tooling/factory-command/factoryRunCodeFacts';
import { uiProps } from '../src/commands/development-tooling/factory-command/factoryUiProps';
const path = 'src/Inventory.svelte';
const second = 'src/Overview.svelte';
const added = 'src/Notes.svelte';
const plan = 'a'.repeat(64);
const rows = [
	uiTestRow(path, 'List', plan),
	uiTestRow(second, 'Totals', plan),
	uiTestRow(added, 'Notes', plan)
];
const field = (name: string, type: string, optional = false) => ({ name, type, optional });
const stock = {
	path,
	componentName: 'Inventory',
	blob: 'b'.repeat(40),
	props: [
		field('heading', 'string'),
		field('count', 'string'),
		field('rows', '{ title: string; tag?: string; total: number }[]')
	]
};
const totals = {
	path: second,
	componentName: 'Overview',
	blob: 'c'.repeat(40),
	props: [
		field('mode', 'Mode'),
		field('items', 'Entry[]'),
		field('footer', 'Snippet', true),
		field('limit', 'number', true)
	],
	typeShapes: [{ name: 'Mode', values: ['open', 'closed'] }]
};
const notes = {
	path: added,
	componentName: 'Notes',
	props: [field('text', 'string'), field('total', 'number'), field('active', 'boolean')]
};
const links = [
	{ label: 'Inspect stock', href: '/?view=stock' },
	{ label: 'See batch', href: '/?page=batches' },
	{ label: 'See batches', href: '/?page=batches' },
	{ label: 'See suppliers', href: '/?page=suppliers' }
];
const navigation = [stock, totals].map((t) => ({
	path: t.path,
	links: t === stock ? links : [],
	callbacks: [],
	shellControls: []
}));
const key = 'candidate feedback';
const mismatch = { stage: 'api', path, prop: 'rows', reason: 'prop type mismatch' };
const spoof = {
	[key]: mismatch,
	'prop declarations': 'INJECTED',
	propDeclarations: 'INJECTED',
	source: 'INJECTED',
	fixtureProps: 'INJECTED'
};

function project(patch: Record<string, unknown> = {}) {
	const trusted = uiTestBinding(rows);
	const { facts, json } = codeFileInput({ ...spoof, 'wave-work': { ...spoof } }, (raw) => ({
		...trusted(raw),
		navigation,
		'target APIs': [stock, totals],
		'new target contracts': [notes],
		...patch
	}));
	const instructions = designPrompt(facts);
	return { facts: JSON.parse(json), instructions, wire: instructions + json };
}

it('delivers exact copyable declarations with only empty defaults and pinned union values', () => {
	const { instructions, wire, facts } = project();
	expect(facts[key]).toBeUndefined();
	expect(wire).not.toContain('INJECTED');
	expect(facts['target APIs']).toEqual([stock, totals]);
	const declarations = [
		'let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; tag?: string; total: number }[] } = $props();',
		'let { mode = "open", items = [], footer, limit }: { mode: Mode; items: Entry[]; footer?: Snippet; limit?: number } = $props();',
		'let { text = "", total = 0, active = false }: { text: string; total: number; active: boolean } = $props();'
	];
	for (const [i, target] of [stock, totals, notes].entries()) {
		expect(instructions).toContain('Verbatim props for ' + target.path + '\n' + declarations[i]);
		expect(uiProps('<script lang="ts">' + declarations[i] + '</script>', true)).toEqual(
			target.props
		);
	}
	expect(instructions).toMatch(/copy.*verbatim/i);
	expect(instructions).toMatch(/do not.*alias/i);
});

it('calls out every page label including the last one and leaves view links alone', () => {
	const { instructions } = project();
	expect(instructions).toContain(
		'Required data-sveltekit-reload on See batch, See batches, See suppliers'
	);
	expect(instructions).toContain(
		'<a href="/?page=suppliers" data-sveltekit-reload>See suppliers</a>'
	);
	expect(instructions).toContain('<a href="/?view=stock">Inspect stock</a>');
	expect(instructions).not.toMatch(/Required data-sveltekit-reload on .*Inspect stock/);
});

it('fills only required record members and never invents an opaque default', () => {
	const custom = {
		...stock,
		props: [field('settings', 'Config')],
		typeShapes: [
			{
				name: 'Config',
				fields: [field('inner', '{ n: number; active: boolean }'), field('detail', 'Snippet', true)]
			}
		]
	};
	const { instructions } = project({ 'target APIs': [custom, totals] });
	expect(instructions).toContain(
		'let { settings = { inner: { n: 0, active: false } } }: { settings: Config } = $props();'
	);
	const opaque = project({ 'target APIs': [{ ...stock, props: [field('x', 'Opaque')] }, totals] });
	expect(opaque.instructions).not.toMatch(/let \{ x =/);
});

it.each([
	...['missing prop', 'prop type mismatch', 'prop optionality mismatch'].map((reason) => ({
		...mismatch,
		reason
	})),
	...['unexpected required prop', 'unexpected optional prop'].map((reason) => ({
		stage: 'api',
		path,
		reason
	}))
])('admits only host API feedback for $reason', (feedback) => {
	const { instructions, facts, wire } = project({ [key]: feedback });
	expect(facts[key]).toEqual(feedback);
	expect(instructions).toMatch(/candidate feedback.*verbatim props/i);
	expect(wire).not.toContain('INJECTED');
});

it.each([
	{ ...mismatch, prop: 'total' },
	{ ...mismatch, prop: 'footer' },
	{ ...mismatch, prop: 'Rows' },
	{ ...mismatch, prop: 'rows.title' },
	{ ...mismatch, path: added, prop: 'text' },
	{ ...mismatch, path: 'src/Unknown.svelte' },
	{ ...mismatch, reason: 'unexpected required prop' },
	{ ...mismatch, reason: 'unexpected optional prop' },
	{ ...mismatch, reason: 'INVALID_BUILD_REQUEST' },
	{ ...mismatch, source: 'INJECTED' },
	{ stage: 'api', path, reason: 'missing prop' }
])('refuses untrusted paths, names and extra feedback fields %#', (feedback) => {
	expect(() => project({ [key]: feedback })).toThrow(
		expect.objectContaining({ code: 'E_UI_CODE_FACTS' })
	);
});

it('requires a prepared path even when a pinned API exists', () => {
	const bind = uiTestBinding(rows.slice(1));
	expect(() => project({ ...bind({}), [key]: mismatch })).toThrow(
		expect.objectContaining({ code: 'E_UI_CODE_FACTS' })
	);
});

it.each([
	[field('rows', '{ title: string } let injected: string; { n: number }[]')],
	[field('rows', 'string'), field('rows', 'number')]
])('never interpolates malformed or duplicate declarations %#', (...props) => {
	expect(() => project({ 'target APIs': [{ ...stock, props }, totals] })).toThrow(
		expect.objectContaining({ code: 'E_UI_CODE_FACTS' })
	);
});
it.each([
	[
		'33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		'task',
		'HubTasksPage',
		'WorkTaskTile'
	],
	[
		'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		'project',
		'HubProjectsPage',
		'ProjectSummaryTile'
	]
])(
	'describes only the pinned delegated selection control for %s',
	(planSha256, item, page, tile) => {
		const targets = [
			{
				path: 'packages/hub/src/built/pages/' + page + '.svelte',
				componentName: page,
				props: [field(item + 's', '{ id: string; title: string }[]')]
			},
			{
				path: 'packages/hub/src/components/projects-sessions/' + tile + '.svelte',
				componentName: tile,
				props: [field('id', 'string')]
			}
		];
		const prompt = (sha: string, rows = targets) =>
			designPrompt({
				'approved design': { planSha256: sha },
				'new target contracts': rows
			});
		expect(prompt(planSha256)).toContain('max-width: 320px');
		expect(prompt(planSha256)).toContain('Open ' + item);
		expect(prompt(planSha256)).toContain('inline SVG arrow');
		expect(prompt(planSha256).includes('checkerboard')).toBe(item === 'project');
		expect(prompt(planSha256).includes('iconKind')).toBe(item === 'task');
		expect(prompt(planSha256)).toContain('data-' + item + '-id');
		expect(prompt(planSha256)).toContain('no imports, callbacks, actions, links');
		expect(prompt(plan)).not.toContain('data-' + item + '-id');
		expect(prompt(planSha256, [notes])).not.toContain('data-' + item + '-id');
	}
);
