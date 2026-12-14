import type { Page } from '@playwright/test';
import { uiStage } from './factoryRunUiStage';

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
};

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function rowTitle(row: Record<string, unknown>): string {
	for (const key of ['title', 'name', 'label', 'question', 'summary', 'task']) {
		const value = text(row[key]);
		if (value) return value;
	}
	return '';
}

/** Derive page content expectations directly from the plan's fixture props (no per-page hardcoding). */
function requirementsFromFixture(props: Record<string, unknown>): FixtureExpectation {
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
	for (const value of Object.values(props)) {
		if (Array.isArray(value)) {
			collectArray(value);
		} else if (isPlainObject(value)) {
			if (Array.isArray(value.rows)) collectArray(value.rows);
			if (Array.isArray(value.options)) collectArray(value.options);
		}
	}
	return { heading, summary, errorText, rows };
}

function selectorFor(target: string) {
	return target.endsWith('/VaultRequests.svelte') ? '[data-part]' : '[data-page-slot] [data-part]';
}

export async function verifyPageContent(
	page: Page,
	part: string,
	width: number,
	mount: { target: string; props: Record<string, unknown> }
) {
	const expected = requirementsFromFixture(mount.props);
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
	if (heading && !bodyLow.includes(heading.toLowerCase()))
		return { ok: false, reason: `expected "${heading}"` };
	if (summary && !bodyLow.includes(summary.toLowerCase()))
		return { ok: false, reason: `expected "${summary}"` };
	if (errorText && !bodyLow.includes(errorText.toLowerCase()))
		return { ok: false, reason: `expected "${errorText}"` };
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
	if (rows.length > 0 && cardEls.length > 0 && cardEls.length !== rows.length)
		return { ok: false, reason: `card count mismatch (expected ${rows.length} cards, found ${cardEls.length})` };
	for (const row of rows) {
		if (!bodyLow.includes(row.title.toLowerCase()))
			return { ok: false, reason: `expected "${row.title}"` };
		if (row.action && !all(controls).some((btn) => content(btn).toLowerCase().includes(row.action.toLowerCase())))
			return { ok: false, reason: `expected action "${row.action}"` };
	}
	return { ok: true };
}
