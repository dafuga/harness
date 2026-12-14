// @harness-uid u_kw7hf3onif
import { isSafePlainRoute } from './uiWiringDraft';
import type { AnnotatedCallout, AnnotatedView } from './uiWiringViews.types';

const CHROME_SELECTOR_RE =
	/#account-btn|\.acct-btn|\.avatar|\.chief-btn|header\.topbar|\.sidebar|\.tabbar/i;

const SYNONYMS: Record<string, readonly string[]> = {
	overview: ['overview', 'status', 'needs', 'blocked', 'progress', 'agents', 'summary', 'count'],
	computers: ['computer', 'computers', 'host', 'hosts', 'machine', 'machines', 'linked'],
	quota: ['quota', 'usage', 'remaining', 'limit', 'credits', 'plan'],
	session: ['session', 'account', 'signed', 'email', 'google', 'example'],
	devices: ['device', 'devices', 'browser', 'phone', 'connected'],
	projects: ['project', 'projects', 'repo', 'repository', 'commit'],
	tasks: ['task', 'tasks', 'blocked', 'progress', 'active', 'work'],
	asks: ['ask', 'asks', 'needs', 'inbox', 'question', 'choice'],
	agents: ['agent', 'agents', 'model', 'online', 'working'],
	reminders: ['reminder', 'reminders', 'due', 'agenda', 'schedule'],
	plans: ['plan', 'plans', 'step', 'steps'],
	scheduled: ['scheduled', 'run', 'runs', 'cron', 'claude', 'tracker'],
	requests: ['request', 'requests', 'vault', 'approval', 'pending', 'history'],
	part: ['part', 'parts', 'page', 'pages', 'component', 'components', 'factory', 'factories'],
	parts: ['part', 'parts', 'page', 'pages', 'component', 'components', 'factory', 'factories'],
	items: ['screenshot', 'screenshots', 'capture', 'captures', 'preview', 'previews', 'gallery']
};

function normWords(text: string): string[] {
	return text
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(/\s+/)
		.filter(Boolean);
}

/** Word-safe candidate text match for callout fallback; never matches 1-2 char chrome like "a". */
export function matchesCandidateText(candidateText: string, label: string): boolean {
	const cand = normWords(candidateText).join(' ');
	const needle = normWords(label).join(' ');
	if (!cand || !needle) return false;
	if (cand === needle || cand.includes(needle)) return true;
	if (cand.length < 3) return false;
	const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(needle);
}

function expectedTokens(callout: Pick<AnnotatedCallout, 'label' | 'prop' | 'port'>): Set<string> {
	const base = [...normWords(callout.label), ...normWords(callout.prop), ...normWords(callout.port)];
	const out = new Set(base);
	for (const token of base) {
		for (const syn of SYNONYMS[token] ?? []) out.add(syn);
	}
	return out;
}

function isDataOpField(c: { kind: string; factory: string }): boolean {
	return c.kind === 'field' && c.factory !== 'ui-local' && c.factory !== 'route';
}

function mismatchReason(callout: AnnotatedCallout): string | undefined {
	if (CHROME_SELECTOR_RE.test(callout.selector)) {
		return `Operation field ${callout.prop} (${callout.factory}) cannot bind to shell chrome (${callout.selector})`;
	}
	const raw = callout.matchedText?.trim();
	if (!raw) return undefined;
	const words = normWords(raw);
	const joined = words.join(' ');
	if (joined.length <= 2 && !/\d/.test(joined)) {
		return `Operation field ${callout.prop} (${callout.factory}) is bound to element "${raw}" which does not show ${callout.label} data`;
	}
	if (words.length <= 5) {
		const isHeadingValue =
			/^(?:title|taskTitle|name|heading)$/i.test(callout.prop) && /(?:\bh1\b|#ny-title)/i.test(callout.selector);
		const isTaskDetailLeaf =
			callout.factory === 'ReadTaskDetail' &&
			/\.(?:ny-task-facts|ny-task-start|ny-current-work|ny-project-identity|ny-status)\b/.test(callout.selector);
		if (isHeadingValue || isTaskDetailLeaf) return undefined;
		const expected = expectedTokens(callout);
		const overlap = words.some((w) => expected.has(w));
		if (!overlap) {
			return `Operation field ${callout.prop} (${callout.factory}) is bound to element "${raw}" which does not show ${callout.label} data`;
		}
	}
	return undefined;
}

/** Refuse operation fields bound to missing elements or elements whose text does not show their data. */
export function boundElementDataIssues(views: readonly AnnotatedView[]): string[] {
	const pageView =
		views.find((v) => v.scope === 'page' && v.viewport === 'desktop') ??
		views.find((v) => v.scope === 'page');
	if (!pageView) return [];
	const issues: string[] = [];
	for (const u of pageView.unmatched ?? []) {
		if (!isDataOpField(u)) continue;
		issues.push(
			`Operation field ${u.prop} (${u.factory}) selector "${u.selector}" does not match any element in the design`
		);
	}
	for (const c of pageView.callouts) {
		if (!isDataOpField(c)) continue;
		const reason = mismatchReason(c);
		if (reason) issues.push(reason);
	}
	return [...new Set(issues)];
}

const VALID_HUB_ROUTE_RE =
	/^\/(?:home|tasks(?:\/:id)?|plans|projects(?:\/:id(?:\/parts(?:\/(?:pages|components|factories)(?:\/:partid)?)?)?)?|agents|scheduled|reminders|vault|settings|needs-you(?:\/:(?:itemid|id))?)?$/i;

const SELECTION_CONTROL_RE =
	/\.ny-choice\b|\.ask-option\b|role=["'](?:radio|option)["']|input\[type=["']?(?:radio|checkbox)|(?:^|[\s>+~])select(?:[.#:\[\s]|$)/i;

const WRITE_METHOD_RE = /^(?:POST|PUT|PATCH|DELETE)\s+/i;
const WRITE_FACTORY_RE = /^(?:Submit|Control|Open\w+Chat|SignOut|SignIn|Sync|Create|Update|Delete)/;

/** Refuse route bindings whose pathname does not match a real Hub route pattern (e.g. /tasksstatusblocked). */
export function validHubRouteIssues(
	bindings: readonly { kind: string; selector: string; label: string; step?: string; route?: string }[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const raw = (b.route ?? b.step ?? '').trim();
		if (!isSafePlainRoute(raw, new Set([raw]))) {
			issues.push(`Route "${raw}" on ${b.selector} (${b.label}) is not a safe plain route for code-part`);
			continue;
		}
		const pathname = raw.split('?')[0].replace(/\/+$/, '') || '/';
		if (!VALID_HUB_ROUTE_RE.test(pathname)) {
			issues.push(`Route "${raw}" on ${b.selector} (${b.label}) does not match any real Hub route pattern`);
		}
	}
	return [...new Set(issues)];
}

/** Refuse write actions bound to selection controls (e.g. .ny-choice, radio, option). */
export function writeOnSelectionControlIssues(
	bindings: readonly {
		kind: string;
		selector: string;
		label: string;
		prop: string;
		factory: string;
		apiRequest?: string;
	}[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'action') continue;
		const isWrite = WRITE_METHOD_RE.test(b.apiRequest ?? '') || WRITE_FACTORY_RE.test(b.factory);
		if (isWrite && SELECTION_CONTROL_RE.test(b.selector)) {
			issues.push(
				`Write action ${b.prop} (${b.factory}) cannot bind to selection control "${b.selector}"; selection controls only update local state and never send`
			);
		}
	}
	return [...new Set(issues)];
}

function isPageComponentPath(target: string, component: string): boolean {
	const stem = target.trim().replace(/\.svelte$/, '').toLowerCase();
	const compStem = (component.trim().split('/').pop() ?? '').replace(/\.svelte$/, '').toLowerCase();
	return compStem === stem || /\/pages\/[^/]+\.svelte$/i.test(component);
}

/** Refuse page plans that read data operations only on child components with no data prop on the page itself. */
export function pageOwnDataPropIssues(
	target: string,
	kind: 'page' | 'component',
	bindings: readonly { kind: string; component: string; prop: string; factory: string }[]
): string[] {
	if (kind !== 'page' || target.trim().endsWith('Shell')) return [];
	const dataReads = bindings.filter(
		(b) => b.kind === 'field' && b.factory !== 'ui-local' && b.factory !== 'route'
	);
	if (!dataReads.length) return [];
	const pageFactories = new Set(
		dataReads.filter((b) => isPageComponentPath(target, b.component)).map((b) => b.factory)
	);
	const allFactories = [...new Set(dataReads.map((b) => b.factory))];
	const issues: string[] = [];
	for (const factory of allFactories) {
		if (!pageFactories.has(factory)) {
			issues.push(
				`Page ${target} reads ${factory} on child components but owns no data prop for ${factory} on the page component itself`
			);
		}
	}
	return issues;
}

function selectorMatchesInnerHtml(html: string, selector: string): boolean {
	const idMatch = /#([A-Za-z0-9_-]+)/.exec(selector);
	if (idMatch) {
		return new RegExp(`\\bid\\s*=\\s*["']${idMatch[1]}["']`, 'i').test(html);
	}
	const hrefMatch = /\[href\s*=\s*["']([^"']+)["']\]/.exec(selector);
	if (hrefMatch) {
		return html.includes(hrefMatch[1]);
	}
	const clsMatch = /\.([A-Za-z0-9_-]+)/g;
	const classes: string[] = [];
	for (let m = clsMatch.exec(selector); m; m = clsMatch.exec(selector)) classes.push(m[1]);
	const lastCls = classes.at(-1);
	if (lastCls) {
		return new RegExp(`\\bclass\\s*=\\s*["'][^"']*\\b${lastCls}\\b`, 'i').test(html);
	}
	return false;
}

function extractSingleContainer(html: string, selector: string): string {
	const cls = /\.([A-Za-z0-9_-]+)/.exec(selector)?.[1];
	const id = /#([A-Za-z0-9_-]+)/.exec(selector)?.[1];
	const marker = id
		? new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid\\s*=\\s*["']${id}["'][^>]*>`, 'i')
		: cls
			? new RegExp(`<([a-z0-9]+)\\b[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${cls}\\b[^"']*["'][^>]*>`, 'i')
			: null;
	if (!marker) return '';
	const open = marker.exec(html);
	if (!open) return '';
	const tag = open[1];
	const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
	tagRe.lastIndex = open.index;
	let depth = 0;
	for (let m = tagRe.exec(html); m; m = tagRe.exec(html)) {
		depth += m[1] ? -1 : 1;
		if (depth === 0) return html.slice(open.index, m.index + m[0].length);
	}
	return '';
}

function extractCardContainers(html: string, cardSelector: string): string {
	for (const part of cardSelector.split(',')) {
		const found = extractSingleContainer(html, part.trim());
		if (found) return found;
	}
	return '';
}

/** Refuse page-owned route/action bindings whose element sits inside a child card's design markup. */
export function bindingOwnerContainmentIssues(
	target: string,
	kind: 'page' | 'component',
	design: readonly { viewport: string; html: string }[],
	bindings: readonly { kind: string; selector: string; label: string; component: string; prop: string }[]
): string[] {
	if (kind !== 'page' || target.trim().endsWith('Shell')) return [];
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html;
	if (!html) return [];
	const cardBindings = bindings.filter(
		(b) =>
			b.kind === 'field' &&
			/(?:Card|Tile)\.svelte$/i.test(b.component) &&
			!/\/StatusCard\.svelte$/i.test(b.component)
	);
	if (!cardBindings.length) return [];
	const cardMarkups = cardBindings.map((cb) => ({
		component: cb.component,
		markup: extractCardContainers(html, cb.selector)
	})).filter((c) => c.markup.length > 0);
	if (!cardMarkups.length) return [];

	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route' && b.kind !== 'action') continue;
		if (!isPageComponentPath(target, b.component)) continue;
		// Whole-card wrapper link on NeedsYouList wraps AskCard externally, not inside it.
		if (/\.ask-card-link\b/i.test(b.selector)) continue;
		for (const card of cardMarkups) {
			if (selectorMatchesInnerHtml(card.markup, b.selector)) {
				issues.push(
					`Binding owner ${b.component} does not contain its element ${b.selector} (${b.label}); assign it to ${card.component}`
				);
				break;
			}
		}
	}
	return [...new Set(issues)];
}
