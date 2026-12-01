import { hasClass, nodeText, parseHtml, queryAll, queryOne } from './htmlQuery';
import type { SsrHost } from './nodeRenderCheck';
import type { LockedRow, RowShadowResult } from './shadowTypes';

function proven(unitId: string, caseId: string, reason: string): RowShadowResult {
	return { unitId, caseId, lane: 'node', verdict: 'proven', reason };
}

function refused(unitId: string, caseId: string, reason: string): RowShadowResult {
	return { unitId, caseId, lane: 'node', verdict: 'refused', stage: 'assertion', reason };
}

const twoPanes = [
	{ key: 'b', side: 'before', heading: 'Before', role: 'before', value: 'x' },
	{ key: 'a', side: 'after', heading: 'After', role: 'after', value: 'y' }
];

export async function checkComparePanesRow(
	row: LockedRow,
	host: SsrHost
): Promise<RowShadowResult | null> {
	const unitId = 'reports.component.shared-primitives-compare-panes';
	const rel = '/src/components/shared-primitives/ComparePanes.svelte';
	const children = await host.makeSnippet('packages/reports', '<span class="v">val</span>');

	const table: Record<
		string,
		{ props: Record<string, unknown>; check: (body: string) => string | null }
	> = {
		'paired-default-class': {
			props: { panes: twoPanes, children },
			check: (b) => {
				const r = parseHtml(b);
				const el = queryOne(r, '[data-harness-component]');
				const groups = queryAll(r, '[role=group]').length;
				if (!el || !hasClass(el, 'ex-panes') || !hasClass(el, 'paired'))
					return `Root class mismatch: ${el?.attrs.class}`;
				return groups === 2 ? null : `Expected 2 groups, got ${groups}`;
			}
		},
		'pane-class-default': {
			props: { panes: twoPanes, children },
			check: (b) => {
				const g = queryOne(parseHtml(b), '[role=group]');
				return g && hasClass(g, 'ex-pane') ? null : `First group class was ${g?.attrs.class}`;
			}
		},
		'framed-default': {
			props: { panes: twoPanes, children },
			check: (b) =>
				queryAll(parseHtml(b), '[role=group]').length === 2
					? null
					: 'Expected 2 role=group elements'
		},
		'headings-default': {
			props: { panes: twoPanes, children },
			check: (b) =>
				queryAll(parseHtml(b), '.ex-pane-head').length === 2
					? null
					: 'Expected 2 .ex-pane-head elements'
		},
		'contents-default': {
			props: { panes: twoPanes, children },
			check: (b) => {
				const el = queryOne(parseHtml(b), '[data-harness-component]');
				return el && !('style' in el.attrs)
					? null
					: `Expected no style attr, got ${el?.attrs.style}`;
			}
		},
		'visible-before': {
			props: { panes: twoPanes, visible: 'before', children },
			check: (b) => {
				const r = parseHtml(b);
				const el = queryOne(r, '[data-harness-component]');
				const groups = queryAll(r, '[role=group]').length;
				if (groups !== 1) return `Expected 1 group, got ${groups}`;
				return el && hasClass(el, 'ex-panes') && !hasClass(el, 'paired')
					? null
					: `Root class was ${el?.attrs.class}`;
			}
		},
		'gap-default-text': {
			props: {
				panes: [
					{
						key: 'b',
						side: 'before',
						heading: 'Before',
						role: 'before',
						value: undefined,
						gap: 'No capture'
					}
				],
				children
			},
			check: (b) => {
				const g = queryOne(parseHtml(b), '[role=group]');
				return g && nodeText(g).includes('No capture')
					? null
					: `Gap text was ${g ? nodeText(g) : 'missing'}`;
			}
		},
		'unframed-children-only': {
			props: { panes: twoPanes, framed: false, children },
			check: (b) => {
				const r = parseHtml(b);
				const g = queryAll(r, '[role=group]').length;
				const h = queryAll(r, '.ex-pane-head').length;
				return g === 0 && h === 0 ? null : `Expected 0 groups and 0 headings, got ${g}, ${h}`;
			}
		},
		'headings-false': {
			props: { panes: twoPanes, headings: false, children },
			check: (b) => {
				const r = parseHtml(b);
				const g = queryAll(r, '[role=group]').length;
				const h = queryAll(r, '.ex-pane-head').length;
				return g === 2 && h === 0 ? null : `Expected 2 groups and 0 headings, got ${g}, ${h}`;
			}
		},
		'contents-true': {
			props: { panes: twoPanes, contents: true, children },
			check: (b) => {
				const el = queryOne(parseHtml(b), '[data-harness-component]');
				return el?.attrs.style?.includes('display: contents')
					? null
					: `Style was ${el?.attrs.style}`;
			}
		}
	};

	const spec = table[row.caseId];
	if (!spec) return null;
	const out = await host.renderComponent('packages/reports', rel, spec.props);
	const err = spec.check(out.body);
	return err
		? refused(unitId, row.caseId, err)
		: proven(unitId, row.caseId, 'ssr-render: verified ComparePanes SSR output.');
}
