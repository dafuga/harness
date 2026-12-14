import { parse } from 'svelte/compiler';

const reports = 'packages/reports/src/';
const shared = reports + 'components/projects-sessions/hub-home/';
const hub = 'packages/hub/src/';
const overview = reports + 'components/projects-sessions/project-overview/ProjectOverview.svelte';
const board = shared + 'HubPersonalBoardView.svelte';
const workspace = reports + 'lib/styles/hub-home/personal-workspace.css';
const outer = ['', '-cards', '-controls', '-responsive'].map(
	(s) => reports + 'lib/styles/project-overview' + s + '.css'
);
export const slotFiles = [board, overview, workspace, ...outer];

function requireSlot(valid: unknown): asserts valid {
	if (!valid) throw Error('Unverified Hub page slot');
}

// The plan may list a tile first. Only the exact committed page entry can opt in.
export function pageRoot(name: string | undefined, path: string) {
	const built =
		/^(?:packages\/(?:hub|reports)\/src\/built\/pages\/|src\/pages\/)Hub([A-Z]\w*)Page\.svelte$/.exec(
			path
		);
	const explorer =
		/^(?:packages\/(?:hub|reports)\/src\/built\/pages\/|src\/pages\/)(Project[A-Z]\w*)\.svelte$/.exec(
			path
		);
	if (
		!built &&
		!explorer &&
		path !== shared + 'HubHomeDashboard.svelte' &&
		path !== hub + 'components/projects-sessions/VaultView.svelte'
	)
		return undefined;
	const expected = built?.[1] ?? explorer?.[1] ?? (path.startsWith(shared) ? 'Home' : 'Vault');
	const allowed = built ? [expected, 'Hub' + expected + 'Page'] : [expected];
	requireSlot(typeof name === 'string' && allowed.includes(name));
	return expected;
}

function source(files: Map<string, string>, path: string) {
	const text = files.get(path);
	requireSlot(text);
	return text;
}

function requireImports(files: Map<string, string>, path: string, specs: string[]) {
	const script = parse(source(files, path), { modern: true }).instance;
	const imports = script?.content.body.flatMap((node) =>
		node.type === 'ImportDeclaration' &&
		!node.specifiers.length &&
		String(node.source.value).endsWith('.css')
			? [node.source.value]
			: []
	);
	requireSlot(JSON.stringify(imports) === JSON.stringify(specs));
}

export function slotSheets(files: Map<string, string>) {
	requireImports(
		files,
		overview,
		outer.map((path) => '../../../' + path.slice(reports.length))
	);
	requireImports(files, board, ['$reports/lib/styles/hub-home/personal-workspace.css']);
	requireSlot(source(files, workspace).includes('.hs-shell .hs-content'));
	requireSlot(source(files, outer[0]).includes('.po-page'));
	requireSlot(source(files, outer[3]).includes('.po-page'));
	return [...outer, workspace];
}

function scopeFor(shell: string, name: string) {
	const script = parse(shell, { modern: true }).instance;
	const declarations = script?.content.body.flatMap((node) =>
		node.type === 'VariableDeclaration' ? node.declarations : []
	);
	const pages = declarations?.find(
		(d) => d.id.type === 'Identifier' && d.id.name === 'SCOPED_PAGES'
	)?.init;
	requireSlot(pages?.type === 'ArrayExpression');
	return pages.elements
		.map((value) => {
			requireSlot(value?.type === 'Literal' && typeof value.value === 'string');
			return value.value;
		})
		.includes(name.toLowerCase());
}

/**
 * Exact content-area geometry from HubPagesShell.layout.css (.hub-shell .content)
 * so rendered page screenshots start top-left with real shell padding instead of
 * being shifted right/down by invisible legacy chrome.
 */
export const PAGE_SLOT_LAYOUT_CSS = [
	'html:has(body[data-hub-page]),body[data-hub-page]{margin:0;padding:0;min-height:100%}',
	'body[data-hub-page] [data-page-slot]{box-sizing:border-box;width:100%;min-height:100vh;margin:0;padding:44px 52px 104px;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:22px}',
	'@media (max-width:1024px){body[data-hub-page] [data-page-slot]{padding:32px 28px 104px}}',
	'@media (max-width:760px){body[data-hub-page] [data-page-slot]{padding:24px 16px 96px}}'
].join('\n');

// Verify pinned HubPagesShell markers, then mount only the clean top-left content
// area ([data-page-slot]) with real HubPagesShell content padding — no invisible
// sidebar/topbar spacers shifting desktop or phone captures.
export function pageSlot(files: Map<string, string>, name: string) {
	const shell = source(files, shared + 'HubPagesShell.svelte');
	for (const role of [
		'shell',
		'sidebar',
		'main',
		'topbar',
		'alerts',
		'page-head',
		'page-title',
		'content'
	])
		requireSlot(shell.includes('class="hs-' + role + '"'));
	requireSlot(
		shell.includes("from './HubHomeDashboard.svelte'") && shell.includes('<HubHomeDashboard')
	);
	const scoped = scopeFor(shell, name);
	return (
		`<div class="hs-content" data-page-slot data-page-scope="${scoped ? 'scoped' : 'unscoped'}" style="visibility:visible"></div>`
	);
}
