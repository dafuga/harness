import type { Page } from '@playwright/test';
import { uiStage } from './factoryRunUiStage';
import { evaluateFilterRule, type UiFilterRule } from './uiWiringFilterRules';

const OBJECT_TEXT_RE = /\[object\s+[A-Z]\w*\]/;
const FUNCTION_TEXT_RE = /\(\s*[^)]*\s*\)\s*=>|\bfunction\s*[A-Za-z_$]*\s*\(/;

export function renderedTextIssues(value: string): string[] {
	const issues: string[] = [];
	if (OBJECT_TEXT_RE.test(value))
		issues.push('Rendered text contains [object Object]; loop arrays with {#each} and render scalar fields');
	if (FUNCTION_TEXT_RE.test(value))
		issues.push('Rendered text prints function source (e.g. () => {}); bind callbacks only to event handlers');
	return issues;
}

export function renderedCardIssues(
	cards: ReadonlyArray<{ text: string }>,
	expectedCount?: number
): string[] {
	const issues: string[] = [];
	if (cards.some((c) => !c.text.trim())) {
		issues.push('Rendered page contains an empty card (no text content); pass row fields into each card and remove empty wrapper cards');
	}
	if (cards.length >= 2) {
		const counts = new Map<string, number>();
		for (const c of cards) {
			const norm = c.text.replace(/\s+/g, ' ').trim();
			if (norm) counts.set(norm, (counts.get(norm) ?? 0) + 1);
		}
		const allRepeated = counts.size > 0 && [...counts.values()].every((n) => n >= 2);
		const doubledExpected = expectedCount !== undefined && expectedCount > 0 && cards.length >= expectedCount * 2;
		if (allRepeated || doubledExpected) {
			issues.push('Rendered page duplicates its list rows (rendered twice); pass rows to the composed catalog component instead of rendering them twice');
		}
	}
	return issues;
}

type ExpectedRow = { title: string; action: string };
type FixtureExpectation = {
	heading: string;
	summary: string;
	errorText: string;
	rows: ExpectedRow[];
	filtered?: boolean;
	emptyText?: string;
};

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function rowTitle(row: Record<string, unknown>): string {
	for (const key of ['title', 'name', 'taskLabel', 'label', 'question', 'summary', 'task']) {
		const value = text(row[key]);
		if (value) return value;
	}
	return '';
}

/** Derive page content expectations directly from the plan's fixture props (applying active filterRule when present). */
export function requirementsFromFixture(
	props: Record<string, unknown>,
	filterRule?: UiFilterRule
): FixtureExpectation {
	const heading = text(props.title ?? props.name ?? props.heading ?? props.question);
	const summary = text(props.summary);
	const errorText = text(props.error);
	const rows: ExpectedRow[] = [];
	const collectArray = (items: unknown[]) => {
		for (const item of items) {
			if (typeof item === 'string' && item.trim()) {
				rows.push({ title: item.trim(), action: '' });
				continue;
			}
			if (!isPlainObject(item)) continue;
			const title = rowTitle(item);
			if (title) rows.push({ title, action: text(item.actionLabel) });
		}
	};
	for (const [key, value] of Object.entries(props)) {
		if (Array.isArray(value)) {
			if (filterRule && key === filterRule.collectionProp) {
				const matched = evaluateFilterRule(value.filter(isPlainObject), filterRule).matching;
				collectArray(matched);
			} else {
				collectArray(value);
			}
		} else if (isPlainObject(value)) {
			if (Array.isArray(value.rows)) collectArray(value.rows);
			if (Array.isArray(value.options)) collectArray(value.options);
		}
	}
	return {
		heading,
		summary,
		errorText,
		rows,
		...(filterRule ? { filtered: true, emptyText: filterRule.emptyText ?? '' } : {})
	};
}

function selectorFor(target: string) {
	return target.endsWith('/VaultRequests.svelte') ? '[data-part]' : '[data-page-slot] [data-part]';
}

export async function verifyPageContent(
	page: Page,
	part: string,
	width: number,
	mount: { target: string; props: Record<string, unknown> },
	filterRule?: UiFilterRule
) {
	const expected = requirementsFromFixture(mount.props, filterRule);
	const selector = selectorFor(mount.target);
	const result = await uiStage('page-content-' + width, () =>
		page.locator(selector).evaluateAll(checkContent, { part, expected })
	);
	if (!result.ok) {
		throw Object.assign(
			new Error(`Required page content missing at ${width}px for ${part}: ${result.reason}`),
			{ code: 'PART_REVIEW_FAILED' }
		);
	}
}

function checkContent(
	nodes: Element[],
	data: { part: string; expected: FixtureExpectation }
): { ok: true } | { ok: false; reason: string } {
	const roots = nodes.filter((node) => node.getAttribute('data-part') === data.part);
	if (roots.length !== 1) return { ok: false, reason: `expected 1 [data-part="${data.part}"], found ${roots.length}` };
	const marker = roots[0];
	const root = marker.closest('[data-page-slot]') ?? marker;
	const visible = (node: Element) =>
		node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
		node.getBoundingClientRect().width > 0 &&
		node.getBoundingClientRect().height > 0;
	const content = (node: Element) => ((node as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim();
	const bodyText = content(root);
	const bodyLow = bodyText.toLowerCase();
	if (/\[object\s+[A-Z]\w*\]|\(\s*[^)]*\s*\)\s*=>|\bfunction\s*[A-Za-z_$]*\s*\(/.test(bodyText))
		return { ok: false, reason: 'rendered text contains [object Object] or function source' };
	const controls = 'button,a[href],[role="button"]';
	const all = (selector: string) => Array.from(root.querySelectorAll(selector)).filter(visible);
	const { heading, summary, errorText, rows } = data.expected;
	const missing: string[] = [];
	const seenMissing = new Set<string>();
	const addMissing = (label: string) => {
		if (!seenMissing.has(label)) {
			seenMissing.add(label);
			missing.push(label);
		}
	};
	if (heading && !bodyLow.includes(heading.toLowerCase())) addMissing(`"${heading}"`);
	if (summary && !bodyLow.includes(summary.toLowerCase())) addMissing(`"${summary}"`);
	if (errorText && !bodyLow.includes(errorText.toLowerCase())) addMissing(`"${errorText}"`);
	const cardEls = all('article, .hx-card, .ny-tile, [data-card]');
	if (cardEls.some((el) => !content(el))) return { ok: false, reason: 'rendered an empty card' };
	if (cardEls.length >= 2) {
		const seenText = new Map<string, number>();
		for (const el of cardEls) {
			const t = content(el);
			if (t) seenText.set(t, (seenText.get(t) ?? 0) + 1);
		}
		if (seenText.size > 0 && [...seenText.values()].every((n) => n >= 2))
			return { ok: false, reason: 'rendered duplicate cards' };
		if (rows.length > 0 && cardEls.length >= rows.length * 2)
			return { ok: false, reason: `duplicated rows (expected ${rows.length} cards, found ${cardEls.length})` };
	}
	if (rows.length === 0 && data.expected.filtered) {
		if (cardEls.length > 0)
			return { ok: false, reason: `card count mismatch (expected 0 cards, found ${cardEls.length})` };
		if (data.expected.emptyText && !bodyLow.includes(data.expected.emptyText.toLowerCase()))
			addMissing(`"${data.expected.emptyText}"`);
	}
	if (rows.length > 0 && cardEls.length > 0 && cardEls.length !== rows.length)
		return { ok: false, reason: `card count mismatch (expected ${rows.length} cards, found ${cardEls.length})` };
	const controlTexts = all(controls).map((btn) => content(btn).toLowerCase());
	for (const row of rows) {
		if (!bodyLow.includes(row.title.toLowerCase())) addMissing(`"${row.title}"`);
		if (row.action && !controlTexts.some((t) => t.includes(row.action.toLowerCase())))
			addMissing(`action "${row.action}"`);
	}
	if (missing.length) return { ok: false, reason: `expected ${missing.join(', ')}` };
	return { ok: true };
}

/** Exported for unit tests: collect all missing required content labels at once. */
export function collectMissingPageContent(
	bodyText: string,
	props: Record<string, unknown>,
	controlTexts: readonly string[] = [],
	filterRule?: UiFilterRule
): string[] {
	const expected = requirementsFromFixture(props, filterRule);
	const bodyLow = bodyText.replace(/\s+/g, ' ').trim().toLowerCase();
	const controlsLow = controlTexts.map((t) => t.replace(/\s+/g, ' ').trim().toLowerCase());
	const missing: string[] = [];
	const seen = new Set<string>();
	const add = (label: string) => {
		if (!seen.has(label)) {
			seen.add(label);
			missing.push(label);
		}
	};
	if (expected.heading && !bodyLow.includes(expected.heading.toLowerCase())) add(`"${expected.heading}"`);
	if (expected.summary && !bodyLow.includes(expected.summary.toLowerCase())) add(`"${expected.summary}"`);
	if (expected.errorText && !bodyLow.includes(expected.errorText.toLowerCase())) add(`"${expected.errorText}"`);
	if (expected.rows.length === 0 && expected.filtered && expected.emptyText && !bodyLow.includes(expected.emptyText.toLowerCase())) {
		add(`"${expected.emptyText}"`);
	}
	for (const row of expected.rows) {
		if (!bodyLow.includes(row.title.toLowerCase())) add(`"${row.title}"`);
		if (row.action && !controlsLow.some((t) => t.includes(row.action.toLowerCase())))
			add(`action "${row.action}"`);
	}
	return missing;
}
