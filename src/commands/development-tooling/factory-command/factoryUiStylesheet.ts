// @harness-uid u_w5kayhyz7r
import { slotFiles, slotSheets } from './factoryUiPageSlot';
import { parse } from 'svelte/compiler';

const desktop = 'packages/desktop/src/lib/styles/';
const reports = 'packages/reports/src/lib/styles/';
const hub = 'packages/hub/src/';
const home = reports + 'hub-home/';
export const sharedHub = 'packages/reports/src/components/projects-sessions/hub-home/';
const layout = hub + 'routes/+layout.svelte';
const owner = hub + 'components/projects-sessions/HubHome.svelte';
const appShell = sharedHub + 'AppShell.svelte';
const opusHome = '$reports/lib/styles/hub-home/opus-home.css';
const shell = sharedHub + 'HubPagesShell.svelte';
const entries = [
	'$desktop/lib/styles/workspace.css',
	'$desktop/lib/styles/design.css',
	'../lib/styles/hub.css',
	'../lib/styles/hub-list.css'
];
const feature = ['$reports/lib/styles/home-scheme.css', '$reports/lib/styles/hub-home/index.css'];
const personal = ['personal-shell', 'personal-shell-scope', 'personal-shell-responsive'].map(
	(name) => '$reports/lib/styles/hub-home/' + name + '.css'
);
const workspace = ['workspace-0', 'workspace-1'];
const design = [
	'design-0',
	'design-1',
	'design-2',
	'projects',
	'remote',
	'evidence',
	'responsive',
	'floating-agent'
];
const sheets = [
	'base',
	'home',
	'sections',
	'states',
	'modal',
	'modal-panes',
	'modal-chat',
	'needs-you',
	'agents-section',
	'reminders',
	'usage',
	'reminder-detail',
	'live-overview',
	'quota',
	'quota-modal',
	'header',
	'board',
	'board-columns',
	'board-cards',
	'board-detail',
	'board-phone'
];
const tokens = reports + 'app-tokens.css';
const light = reports + 'app-theme-light.css';

function refuse(): never {
	throw Error('Unverified Hub stylesheet');
}
function resolve(spec: string) {
	if (spec.startsWith('$desktop/')) return spec.replace('$desktop/', 'packages/desktop/src/');
	if (spec.startsWith('$reports/')) return spec.replace('$reports/', 'packages/reports/src/');
	return spec.replace('../', hub);
}

// All Git paths originate here. Neither a request nor a CSS import can add a path.
export function styleFiles(shared: boolean, slot = false, target = '') {
	const base = [
		layout,
		...entries.map(resolve),
		tokens,
		light,
		...[...workspace, ...design].map((s) => desktop + s + '.css')
	];
	if (slot) base.push(...slotFiles);
	if (!shared) return base;
	return [
		...base,
		owner,
		shell,
		appShell,
		home + 'opus-shell.css',
		home + 'opus-home.css',
		...(sharedPage(target) ? [target] : []),
		...[...feature, ...personal].map(resolve),
		...sheets.map((s) => home + s + '.css')
	];
}
function imports(source: string, expected: string[]) {
	const script = parse(source, { modern: true }).instance;
	const styles = script?.content.body.flatMap((node) => {
		if (node.type !== 'ImportDeclaration' || typeof node.source.value !== 'string') return [];
		if (!node.source.value.endsWith('.css')) return [];
		if (node.specifiers.length) refuse();
		return [node.source.value];
	});
	if (JSON.stringify(styles) !== JSON.stringify(expected)) refuse();
	return expected.map(resolve);
}

const children = new Map([
	[desktop + 'design.css', design.map((k) => './' + k + '.css')],
	[home + 'index.css', sheets.map((k) => './' + k + '.css')],
	[desktop + 'workspace.css', workspace.map((k) => './' + k + '.css')]
]);

function child(parent: string, spec: string) {
	if (children.get(parent)?.includes(spec)) {
		const dir = parent.slice(0, parent.lastIndexOf('/') + 1);
		return dir + spec.slice(2);
	}
	if (parent === desktop + 'workspace.css' || parent === desktop + 'workspace-0.css') {
		for (const path of [tokens, light])
			if ('../../../../' + path.slice('packages/'.length) === spec) return path;
	}
	return refuse();
}

// Inline only known, literal imports. No external resources, font loading, or HTML breakouts.
function offline(css: string) {
	const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
	if (!clean.trim()) refuse();
	if (
		/@(?!media\b|keyframes\b)|\b(?:url|src|image|image-set|expression|cross-fade)\s*\(/i.test(clean)
	)
		refuse();
}
function required(files: Map<string, string>, path: string) {
	return files.get(path) ?? refuse();
}

function checkTheme(files: Map<string, string>, css: string) {
	const dark = required(files, tokens),
		paper = required(files, light);
	if (!/:root\[data-theme=['"]light['"]\]/.test(paper)) refuse();
	for (const sheet of [dark, paper]) {
		if (!sheet.includes('--hx-color-background:') || !sheet.includes('--hx-color-text:')) refuse();
	}
	if (!dark.includes('--hx-font-family-body:')) refuse();
	if (!/font-family:\s*var\(--hx-font-family-body\)/.test(css)) refuse();
	if (!/background:\s*var\(--hx-color-background\)/.test(css)) refuse();
}

// Consume only the import prelude. Leave comments and all following rules intact.
function flatten(css: string, load: (spec: string) => string) {
	const token =
		/\s+|\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*(['"])([./\w-]+\.css)\1\s*\)|(['"])([./\w-]+\.css)\3)\s*;/y;
	let offset = 0;
	const chunks: string[] = [];
	for (let match = token.exec(css); match; match = token.exec(css)) {
		const spec = match[2] ?? match[4];
		chunks.push(spec ? load(spec) : match[0]);
		offset = token.lastIndex;
	}
	return chunks.join('') + css.slice(offset);
}

function sharedPage(target: string) {
	return (
		target.startsWith(sharedHub) && /^[A-Za-z]\w*Page\.svelte$/.test(target.slice(sharedHub.length))
	);
}
function addShellStyles(files: Map<string, string>, target: string, roots: string[]) {
	if (files.has(appShell)) {
		roots.push(
			...imports(required(files, appShell), [
				...personal,
				'$reports/lib/styles/hub-home/opus-shell.css'
			])
		);
		if (sharedPage(target) && required(files, target).includes(opusHome))
			roots.push(...imports(required(files, target), [opusHome]));
	} else roots.push(...imports(required(files, shell), personal));
}
export function hubCascade(files: Map<string, string>, shared: boolean, slot = false, target = '') {
	const roots = imports(required(files, layout), entries);
	if (shared) {
		roots.push(...imports(required(files, owner), feature));
		addShellStyles(files, target, roots);
	}
	if (slot) roots.push(...slotSheets(files));
	const used = new Set<string>();
	function expand(path: string): string {
		if (used.has(path)) refuse();
		used.add(path);
		const css = required(files, path);
		if (css.includes('\0') || css.includes('\\') || /<\/style|<!--/i.test(css)) refuse();
		const result = flatten(css, (spec) => expand(child(path, spec)));
		offline(result);
		return result;
	}
	const css = roots.map(expand).join('\n');
	if (!used.has(tokens) || !used.has(light)) refuse();
	checkTheme(files, css);
	return css;
}
