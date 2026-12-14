import { parse } from 'svelte/compiler';

type Visit = (value: unknown, visit: (node: Record<string, unknown>) => void) => void;
const chrome =
	/(?:^|[\s_-])(?:sidebar|top-?bar|chief-btn|chief-widget|nav-item|nav-more|nav-home|account-btn)(?:$|[\s_-])/i;

function attrText(
	attributes: Array<{ name: string; start: number; end: number }>,
	name: string,
	source: string
): string {
	const a = attributes.find((attr) => attr.name === name);
	if (!a) return '';
	return source
		.slice(a.start, a.end)
		.replace(/^[^=]*=/, '')
		.replace(/['"{}:]/g, ' ')
		.trim();
}

function isPlannedPageNav(
	attributes: Array<{ name: string; start: number; end: number }>,
	source: string,
	allowedSelectors?: readonly string[]
): boolean {
	if (!allowedSelectors?.length) return false;
	const ariaLabel = attrText(attributes, 'aria-label', source);
	if (!ariaLabel) return false;
	const classes = attrText(attributes, 'class', source).split(/\s+/).filter(Boolean);
	const id = attrText(attributes, 'id', source);
	if (classes.some((c) => chrome.test(c)) || (id && chrome.test(id))) return false;
	return allowedSelectors.some((sel) => {
		if (id && new RegExp(`\\bnav#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s.:#[\\],>~+])`, 'i').test(sel)) {
			return true;
		}
		return classes.some((cls) =>
			new RegExp(`\\bnav\\.${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s.:#[\\],>~+])`, 'i').test(sel)
		);
	});
}

function shellElement(
	node: Record<string, unknown>,
	source: string,
	allowedSelectors?: readonly string[]
) {
	if (node.type === 'Component')
		return /(?:PagesShell|Sidebar|TopBar|ChiefOfStaff|ChiefWidget)$/.test(String(node.name));
	if (node.type !== 'RegularElement') return false;
	const attributes = node.attributes as Array<{ name: string; start: number; end: number }>;
	if (node.name === 'nav') return !isPlannedPageNav(attributes, source, allowedSelectors);
	return attributes.some((a) => {
		if (!['class', 'role', 'id', 'data-testid'].includes(a.name)) return false;
		const value = source
			.slice(a.start, a.end)
			.replace(/^[^=]*=/, '')
			.replace(/['"{}:]/g, ' ');
		return a.name === 'role' ? /\b(?:navigation|banner)\b/.test(value) : chrome.test(value);
	});
}
export function checkPageBoundary(
	source: string,
	walk: Visit,
	allowedSelectors?: readonly string[]
) {
	const issues: string[] = [];
	walk(parse(source, { modern: true }).fragment, (node) => {
		if (shellElement(node, source, allowedSelectors))
			issues.push(String(node.name) + ' belongs to HubPagesShell. Render only page content.');
	});
	return issues;
}

/** Applied only to planning artboards; never add overlays to TestFactory evidence. */
export function layoutSheetHtml(html: string, target: string, kind?: string) {
	if (target === 'HubPagesShell')
		return (
			html +
			`<style>
 main.content{visibility:hidden!important;position:relative;min-height:50vh}
 main.content::before{content:"Page content";visibility:visible;position:absolute;inset:20px;display:grid;place-items:center;border:1px dashed #a6abb2;border-radius:12px;background:#f6f6f4;color:#565d65;font:500 16px system-ui}
 main.content>*{display:none!important}
 </style>`
		);
	if (kind !== 'page' || !html.includes('data-page-content')) return html;
	return (
		html +
		`<style>
 [data-page-content]{outline:2px dashed #76614b;outline-offset:-2px;position:relative}
 [data-page-content]::before{content:"Page component";position:absolute;top:2px;right:4px;font:600 11px/16px system-ui;color:#614829;background:#fff6e3;padding:1px 6px;border-radius:4px;z-index:1}
 </style>`
	);
}

const widgetStates = [
	'closed',
	'open',
	'typing',
	'sending',
	'reply streaming',
	'error',
	'offline',
	'unread badge',
	'phone Chief'
];
export function widgetStateIssues(
	target: string,
	states: readonly { name: string; fixtureProps?: unknown; notApplicable?: string }[]
) {
	if (target !== 'HubChiefOfStaff') return [];
	const applied = new Set(
		states.filter((s) => s.fixtureProps && !s.notApplicable).map((s) => s.name)
	);
	return widgetStates
		.filter((name) => !applied.has(name))
		.map((name) => 'Chief widget requires a distinct rendered state with fixtureProps: ' + name);
}
export function layoutInstructions(target: string) {
	if (target === 'HubChiefOfStaff')
		return (
			'In addition to standard states include each of these exact state names once with distinct typed fixtureProps: ' +
			widgetStates.join(', ') +
			'. Open the panel for typing, sending, streaming and error. Use SendChiefMessage only on send and keep badge and toggle local.'
		);
	if (target === 'HubPagesShell')
		return 'Only the layout owns the sidebar, top bar and Chief widget. Render the Chief widget as a child. Slot content renders exactly once. The plan placeholder is never live markup.';
	return 'Never emit shell chrome in a page. No nav, sidebar, top bar or Chief widget. Only render page content. Do not render plan annotations, outlines or labels.';
}
