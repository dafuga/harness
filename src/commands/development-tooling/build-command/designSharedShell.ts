// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	brandGrid,
	brandTiles
} from '../../../../packages/reports/src/utils/development-tooling/brandMark';
import { ExpectedCliError } from '../../../core/errors';

import { hubSnapshot, frameSnapshot, snapshotInstructions } from './designHubSnapshot';
const reports = 'packages/reports/src';
const hub = 'components/projects-sessions/hub-home';
const kit = 'components/explorer-ui/explorer-kit';
const primitives = 'components/shared-primitives';

function source(root: string, path: string) {
	const target = resolve(realpathSync(root), reports, path);
	if (realpathSync(target) !== target)
		throw new ExpectedCliError('Design inputs cannot use symbolic links.');
	return readFileSync(target, 'utf8');
}

function mark() {
	const tiles = brandTiles
		.map(({ x, y, size }) => `<rect x="${x}" y="${y}" width="${size}" height="${size}"/>`)
		.join('');
	return `<svg data-brand-mark="modular-h" aria-hidden="true" fill="currentColor" width="22" height="22" viewBox="0 0 ${brandGrid} ${brandGrid}">${tiles}</svg>`;
}

function navigation(root: string) {
	const shell = source(root, hub + '/HubPagesShell.svelte');
	const list = shell.match(/const PAGES[^=]*=\s*\[([^\]]+)\]/)?.[1] ?? '';
	const tabs = shell.match(/const TAB_IDS[^=]*=\s*\[([^\]]+)\]/)?.[1] ?? '';
	const pages = [...list.matchAll(/id:\s*'([\w-]+)',\s*label:\s*'([\w -]+)'/g)];
	if (!pages.length || !tabs) throw new ExpectedCliError('Cannot read HubPagesShell navigation.');
	const items = pages.map(([, id, label]) => ({ id, label, tab: tabs.includes("'" + id + "'") }));
	const button = ({ id, label }: (typeof items)[number]) =>
		`<button class="hs-nav-item" data-page="${id}"><span class="hs-nav-label">${label}</span></button>`;
	const extra = (name: string) =>
		`<button class="hs-nav-item"><span class="hs-nav-label">${name}</span></button>`;
	const vault = shell.includes('data-action="vault"') ? extra('Vault') : '';
	const more =
		items
			.filter((x) => !x.tab)
			.map(button)
			.join('') + vault;
	const side = `<nav class="hs-sidebar" aria-label="Pages"><div class="hs-brand">Harness Hub</div>${items.map(button).join('')}${vault}</nav>`;
	const phone = `<nav class="hs-tabbar" aria-label="Main tabs">${items
		.filter((x) => x.tab)
		.map(button)
		.join(
			''
		)}<details class="hs-more"><summary class="hs-nav-item"><span class="hs-nav-label">More</span></summary><div class="hs-more-list">${more}</div></details></nav>`;
	return { side, phone, labels: items.map((x) => x.label) };
}

function hubLayout(root: string, needsOnly: boolean) {
	const nav = navigation(root);
	const logo = mark();
	const header = `<header class="hh-topbar"><a class="hh-brand" aria-label="Harness"><span class="hh-brand-mark">${logo}</span></a><span class="hh-crumb">${needsOnly ? 'Needs you' : 'Home'}</span><div class="hh-account"><button class="hh-account-trigger"><span class="hh-avatar hh-avatar-me">A</span><span class="hh-account-name">Account</span></button></div></header>`;
	const frame = `<div class="home-scheme"><div class="home-page hh-home">${header}<div class="hs-shell">${nav.side}<div class="hs-main"><div class="hs-content design-page"><!-- PAGE_CONTENT --></div></div>${nav.phone}</div></div></div>`;
	const styles = [
		'base',
		'home',
		'sections',
		'personal-shell',
		'personal-shell-scope',
		'personal-shell-responsive'
	];
	const shared = styles
		.map((name) => source(root, 'lib/styles/hub-home/' + name + '.css'))
		.join('\n');
	// The shared tablet rail hides labels for icons. Text-only page links need a visible fallback.
	const css =
		shared +
		`@media (min-width:720px) and (max-width:1099px){
 .hs-sidebar{padding-inline:var(--hx-space-2)}
 .hs-sidebar .hs-nav-label:only-child{position:static;width:auto;height:auto;clip:auto;white-space:normal;font-size:var(--hx-type-size-tab-label)}
 }
 @media (max-width:719px){.hs-content.design-page{padding-inline:var(--hx-space-4)}}`;
	return { frame, css, logo, labels: nav.labels };
}

/** Read the project's reviewed inputs. Standalone overlays and other projects never inherit Hub navigation. */
export function loadSharedShell(root: string, input: Record<string, unknown>) {
	const project = existsSync(join(root, reports, 'lib/styles/app-tokens.css'));
	if (!project && input['hub-build'] === undefined && input['hub-slot'] === undefined)
		return undefined;
	const target = [input['page-name'], input['canvas-name']].join(' ');
	const snapshot = hubSnapshot(root, target, input);
	if (snapshot)
		return {
			snapshot,
			tokens: snapshot.tokens,
			layout: undefined,
			components: [],
			palette: undefined
		};
	const useHub =
		/\b(?:Hub|Needs[-_ ]?You|Tracker|Reminders|Tasks|Plans|Scheduled|Vault|Private|Lists|ConnectDevice|NewDevice|Xfeed|Projects|Agents|Settings)/i.test(
			target
		) && !/(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay|Game)\b/i.test(target);
	const tokens = ['app-tokens', 'app-theme-light']
		.map((name) => source(root, 'lib/styles/' + name + '.css'))
		.join('\n');
	const components = ['Card', 'Pill', 'Notice', 'EmptyState', 'Modal', 'Select'].map(
		(name, index) => {
			const file = (index < 4 ? kit : primitives) + '/' + name + '.svelte';
			const component = source(root, file);
			const variants = component.match(/variant\?: ([^;]+);/)?.[1]?.match(/'[a-z-]+'/g);
			return variants ? name + ' (' + variants.join(', ') + ')' : name;
		}
	);

	const layout = useHub ? hubLayout(root, /needs[-_ ]?you/i.test(target)) : undefined;
	const palette = tokens.match(/--hx-color-[\w-]+:\s*#[a-f\d]+;/gi)?.join(' ');
	return { tokens, layout, components, palette, snapshot };
}

export function designInstructions(shell: NonNullable<ReturnType<typeof loadSharedShell>>) {
	if (shell.snapshot) return snapshotInstructions(shell.snapshot);
	const header = shell.layout
		? `The command supplies the actual Hub header, modular logo and responsive navigation (${shell.layout.labels.join(', ')}). Draw only page content inside one main. No app header, navigation, sidebar or account controls. Available content widths desktop 1144, tablet 648, phone 358. Keep fixed controls clear of the mobile bottom tabs.`
		: '';
	return `Use the shared project design system. Use {{HARNESS_MARK}} for the Harness logo, never a letter. Components: ${shell.components.join(', ')}. Use CSS variables from the shared tokens, supplied by the command (dark then light): ${shell.palette}. ${header} Return a full HTML document, including title, charset and viewport. Put page styles in head and scope them to main and its descendants. No scripts or external resources.`;
}

export function frameDesign(
	shell: NonNullable<ReturnType<typeof loadSharedShell>>,
	html: string,
	size = '1440x900'
) {
	const { layout, tokens } = shell;
	const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
	const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
	if (!head || !body || !/^\s*<!doctype html>/i.test(html))
		throw new ExpectedCliError('Expected a complete design document.');
	const css = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
	const meta = head.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
	if (shell.snapshot) {
		const tags = meta.replace(/<meta\b[^>]*\bname=["']?artboard-size\b[^>]*>/gi, '');
		return frameSnapshot(
			shell.snapshot,
			tags + '<meta name="artboard-size" content="' + size + '">',
			body,
			css
		);
	}
	if (!layout)
		return html
			.replaceAll('{{HARNESS_MARK}}', mark())
			.replace(/<style\b|<\/head>/i, (tag) => '<style>' + tokens + '</style>' + tag);
	if (/<nav\b|class=["'](?:hh-topbar|hs-sidebar|hs-tabbar)/i.test(body))
		throw new ExpectedCliError('Duplicate Hub navigation in page content.');
	const content = body.replaceAll('{{HARNESS_MARK}}', layout.logo);
	const frame = layout.frame.replace('<!-- PAGE_CONTENT -->', () => content);
	return `<!doctype html><html lang="en" data-theme="light"><head>${meta}<style>${tokens}\n${layout.css}\nbody{margin:0}.design-page{background:var(--hx-color-background);flex:1;min-width:0}@scope (.design-page){${css}}</style></head><body>${frame}</body></html>`;
}
