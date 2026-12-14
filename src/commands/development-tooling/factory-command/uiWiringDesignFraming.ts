import type { UiWiringDesignViewport } from './uiWiringDesign.types';

export const isShellTarget = (target: string) => target.trim().endsWith('Shell');

export function extractBalancedBlock(source: string, openBrace: number): { inner: string; end: number } | undefined {
	let depth = 0;
	for (let i = openBrace; i < source.length; i++) {
		if (source[i] === '{') depth++;
		else if (source[i] === '}' && --depth === 0) return { inner: source.slice(openBrace + 1, i).trim(), end: i + 1 };
	}
	return undefined;
}

const PAGE_CHROME_RE =
	/<aside\b|<(?:header|div|nav|section|button)\b[^>]*class=["'][^"']*\b(?:topbar|sidebar|side|hh-topbar|hs-sidebar|chief-btn)\b/i;
const DARK_TOKEN_RE = /--hx-color-(background|surface)\s*:\s*#([0-9a-f]{3}|[0-9a-f]{6})\b/gi;
const ROOT_BG_RE = /(?:^|[}\s])(?:body|main|html)\b[^{]*\{[^}]*\bbackground(?:-color)?\s*:\s*#([0-9a-f]{3}|[0-9a-f]{6})\b/gi;
const SCHEME_RE = /color-scheme\s*:\s*(light|dark)\b/gi;

function isDarkHex(hex: string): boolean {
	const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
	const r = parseInt(full.slice(0, 2), 16) / 255;
	const g = parseInt(full.slice(2, 4), 16) / 255;
	const b = parseInt(full.slice(4, 6), 16) / 255;
	return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2;
}

function stripCssBlocks(css: string, re: RegExp): string {
	let out = '';
	let cursor = 0;
	re.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = re.exec(css)) !== null) {
		out += css.slice(cursor, match.index);
		const block = extractBalancedBlock(css, match.index + match[0].length - 1);
		cursor = block ? block.end : css.length;
		re.lastIndex = cursor;
	}
	return out + css.slice(cursor);
}

function hasDarkThemeCss(html: string, css: string): boolean {
	if (/data-theme=["']light["']/i.test(html)) return false;
	const base = stripCssBlocks(
		stripCssBlocks(css, /@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{/gi),
		/\[data-theme=["']dark["']\][^{]*\{/gi
	);
	let lastBg: string | undefined;
	let lastSurface: string | undefined;
	DARK_TOKEN_RE.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = DARK_TOKEN_RE.exec(base)) !== null) {
		if (match[1].toLowerCase() === 'background') lastBg = match[2];
		else lastSurface = match[2];
	}
	let lastRootBg: string | undefined;
	ROOT_BG_RE.lastIndex = 0;
	while ((match = ROOT_BG_RE.exec(base)) !== null) lastRootBg = match[1];
	const effectiveHex = lastRootBg ?? lastBg ?? lastSurface;
	if (effectiveHex) return isDarkHex(effectiveHex);
	let lastScheme: string | undefined;
	SCHEME_RE.lastIndex = 0;
	while ((match = SCHEME_RE.exec(base)) !== null) lastScheme = match[1].toLowerCase();
	return lastScheme === 'dark';
}

const INTERNAL_JARGON_RE =
	/\b(?:page-shaped|screenshot wells?|ui-local|fixtureProps|uiWiring|plan\.json|TestFactory|UIPlanFactory|UIBuildFactory|hubExplorerLoad|factoryHubRealTypes|appStyleTokens|HubPagesShell)\b/gi;
const OPERATION_PROSE_RE =
	/\b(?:Read(?:Agents|Tasks|TaskDetail|Plans|Project|Projects|Reminders|Requests|Scheduled|Session|Devices|Computers|Quota|OverviewStatus|OpenAsks|PartsOverview|PartsList|PartDetail|Registry)|ListProjects|OpenAgentChat|OpenTaskChat|ControlTask|SubmitAnswer|SubmitFeedback|SendChiefMessage|SetScope|SignInGoogle|SignOut)\b/g;

function visibleText(html: string): string {
	return html
		.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ')
		.replace(/<[^>]+>/g, ' ');
}

const EXPLORER_SOURCE_PROSE_RE = /\b(?:Read(?:PartsOverview|PartsList|PartDetail|Registry))\b/g;

function internalLeakIssues(target: string, vp: UiWiringDesignViewport): string[] {
	const found = new Set<string>();
	const allText = visibleText(vp.html);
	for (const m of allText.matchAll(INTERNAL_JARGON_RE)) found.add(m[0]);
	let proseHtml = vp.html
		.replace(/<li\b[^>]*>[\s\S]*?<\/li>/gi, ' ')
		.replace(/<article\b[^>]*>[\s\S]*?<\/article>/gi, ' ')
		.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi, ' ')
		.replace(/<a\b[^>]*class=["'][^"']*\b(?:factory-card|tile|card)\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, ' ');
	for (const m of visibleText(proseHtml).matchAll(EXPLORER_SOURCE_PROSE_RE)) found.add(m[0]);
	if (/FactoryDetail$/i.test(target.trim())) {
		proseHtml = proseHtml
			.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi, ' ')
			.replace(/<(?:nav|div|p)\b[^>]*class=["'][^"']*\b(?:crumbs?|breadcrumbs?)\b[^"']*["'][^>]*>[\s\S]*?<\/(?:nav|div|p)>/gi, ' ');
	}
	for (const m of visibleText(proseHtml).matchAll(OPERATION_PROSE_RE)) found.add(m[0]);
	return [...found].map(
		(word) => `Page design for ${target} (${vp.viewport}) leaks internal wording "${word}" in visible page text`
	);
}

/** Reject Hub/Explorer page designs that bring their own sidebar/topbar, dark theme, or internal prose leaks outside HubPagesShell. */
export function designFramingIssues(
	target: string,
	kind: 'page' | 'component',
	design: readonly UiWiringDesignViewport[]
): string[] {
	if (kind !== 'page' || isShellTarget(target) || !/^(?:Hub|Project)/.test(target.trim())) return [];
	const issues: string[] = [];
	for (const vp of design) {
		if (PAGE_CHROME_RE.test(vp.html))
			issues.push(`Page design for ${target} (${vp.viewport}) includes its own sidebar or top bar outside HubPagesShell`);
		if (hasDarkThemeCss(vp.html, vp.css))
			issues.push(`Page design for ${target} (${vp.viewport}) uses a dark theme instead of the HubPagesShell light palette`);
		issues.push(...internalLeakIssues(target, vp));
	}
	return issues;
}

/** Strip outer top padding/margin from page-root CSS selectors in the prompt copy so models do not copy frame padding into flush page roots. */
export function stripPageRootFramePadding(css: string): string {
	return css.replace(/([^{}@]+)\{([^{}]+)\}/g, (full, rawSel: string, rawBody: string) => {
		const selectors = rawSel
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		const isPageRootSel = (s: string) =>
			/^(?:main(?:\.[\w-]+|\[data-part=[^\]]+\])?|\.ny|\.page|\.ny-wrap|\.page-wrap)$/i.test(s);
		if (!selectors.length || !selectors.some(isPageRootSel)) return full;
		const cleaned = rawBody
			.replace(/\bpadding(?:-top)?\s*:[^;]+;?/gi, 'padding: 0;')
			.replace(/\bmargin-top\s*:[^;]+;?/gi, 'margin-top: 0;');
		return `${rawSel}{${cleaned}}`;
	});
}

export function designPromptSection(
	design?: readonly UiWiringDesignViewport[],
	target = ''
): string {
	if (!design?.length) return '';
	const shell = isShellTarget(target);
	const sizingRule = shell
		? 'keep artboard html/body background, font and full-viewport height min-height:100vh;height:100dvh on the component root, scope button rules as <root> button.<class> with appearance:none so global app button styles never override them, keep min-height:0 on .shell header.topbar so global .topbar min-height never stretches it'
		: 'size the component to its own content height (NEVER set min-height:100vh or height:100dvh on a non-shell component or page heading root), set padding:0;margin:0 on the page root (the shell owns outer spacing), scope button rules as <root> button.<class> with appearance:none so global app button styles never override them';
	const parts = [
		`Approved design HTML and CSS (reproduce this design exactly: keep the DOM structure and class names, put the CSS in the component’s own <style> block, add media queries for tablet and phone from the other viewports, replace sample rows with {#each} over the planned array prop, replace sample copy with the fields of the row, show every planned state, keep no sample data in the source, and Never add elements that the approved design lacks such as extra count pills or badges; ${sizingRule}, and never put "inherit" inside a CSS font shorthand):`
	];
	for (const vp of design) {
		parts.push(`--- ${vp.viewport} HTML ---\n${vp.html}`);
		if (vp.css) {
			const promptCss = shell ? vp.css : stripPageRootFramePadding(vp.css);
			parts.push(`--- ${vp.viewport} CSS ---\n${promptCss}`);
		}
	}
	return parts.join('\n');
}
