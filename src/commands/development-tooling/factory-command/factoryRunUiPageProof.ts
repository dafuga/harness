import { basename } from 'node:path';
import type { Page } from '@playwright/test';
import { uiStage } from './factoryRunUiStage';

// Only the pinned page slot receives these checks. Shared primitives are isolated examples.
const lists = {
	HubAgentsPage: ['Agents', 'agents', 'task', 'Open chat'],
	HubTasksPage: ['Tasks', 'tasks', 'title', 'Open task'],
	HubProjectsPage: ['Projects', 'projects', 'activity', 'Open project'],
	HubScheduledPage: ['Scheduled', 'runs', 'title', 'Open chat'],
	HubSettingsPage: ['Settings', 'settings', 'title', ''],
	HubPlansPage: ['Plans', 'plans', 'title', 'Open steps'],
	HubRemindersPage: ['Reminders', 'reminders', 'title', 'Open'],
	VaultRequests: ['', 'requests', 'task', 'Review'],
	HubNeedsYouAnswerPage: ['', 'choices', 'title', ''],
	HubProjectDetailPage: ['', 'apps', 'name', 'Open'],
	HubHomeDashboard: ['', 'tiles', 'label', '']
} as const;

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

function text(value: unknown) {
	return typeof value === 'string' ? value.trim() : '';
}

function requirements(name: string, props: Record<string, unknown>, width: number) {
	if (name === 'HubTaskDetailPage')
		return { heading: text(props.title), summary: '', cards: [], action: 'Open chat' };
	if (!Object.hasOwn(lists, name)) return undefined;
	const [title, key, field, label] = lists[name as keyof typeof lists];
	const rows =
		key === 'reminders'
			? [props.work, props.personal].flatMap((group) => {
					const list = (group as { rows?: unknown[] })?.rows;
					if (!Array.isArray(list)) throw Error('Missing reminder group');
					return list;
				})
			: props[key];
	if (!Array.isArray(rows)) throw new Error('Required page content lacks fixture rows');
	const cards = rows.map((row: Record<string, unknown>) => {
		const title = text(row[field]);
		const identity = key === 'agents' && width === 390 ? (row.phoneName ?? row.name) : row.name;
		const action = key === 'choices' ? title : label || text(row.actionLabel);
		return { title, identity: text(identity), action };
	});
	const heading = title || text(props.question ?? props.name);
	const summary = key === 'agents' ? text(props.summary) || 'Your team, ready when you are.' : '';
	const action =
		new Map([
			['tiles', 'Open inbox'],
			['apps', 'Open project'],
			['reminders', 'New reminder']
		]).get(key) ?? '';
	return { heading, summary, cards, action };
}

function invalid(part: string, width: number): never {
	throw Object.assign(new Error('Required page content missing at ' + width + 'px for ' + part), {
		code: 'PART_REVIEW_FAILED'
	});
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
	const expected = requirements(basename(mount.target, '.svelte'), mount.props, width);
	if (!expected) return;
	const selector = selectorFor(mount.target);
	const valid = await uiStage('page-content-' + width, () =>
		page.locator(selector).evaluateAll(checkContent, {
			part,
			expected,
			detail: ['HubProjectDetailPage.svelte', 'HubTaskDetailPage.svelte'].includes(
				basename(mount.target)
			)
		})
	);
	if (!valid) invalid(part, width);
}

function checkContent(
	nodes: Element[],
	data: { part: string; detail: boolean; expected: NonNullable<ReturnType<typeof requirements>> }
) {
	const roots = nodes.filter((node) => node.getAttribute('data-part') === data.part);
	if (roots.length !== 1) return false;
	const marker = roots[0];
	const root = data.detail ? marker.closest('[data-page-slot]') : marker;
	if (!root) return false;
	const visible = (node: Element) =>
		node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
		node.getBoundingClientRect().width > 0 &&
		node.getBoundingClientRect().height > 0;
	const content = (node: Element) => (node as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
	const bodyText = content(root);
	if (/\[object\s+[A-Z]\w*\]|\(\s*[^)]*\s*\)\s*=>|\bfunction\s*[A-Za-z_$]*\s*\(/.test(bodyText))
		return false;
	const hasStyle =
		(root.classList.length > 0 || Boolean(root.querySelector('[class]'))) &&
		root.ownerDocument.querySelectorAll('style,link[rel="stylesheet"]').length > 0;
	if (!hasStyle) return false;
	const controls = 'button,a[href],[role="button"]';
	const all = (selector: string) => Array.from(root.querySelectorAll(selector)).filter(visible);
	const { heading, summary, action, cards } = data.expected;
	if (
		heading &&
		!all('h1,h2,[role="heading"]').some((h) => marker.contains(h) && content(h).includes(heading))
	)
		return false;
	if (summary && !content(root).includes(summary)) return false;
	if (action && !all(controls).some((button) => content(button).includes(action))) return false;
	const cardEls = all('article, .hx-card, .ny-tile, [data-card]');
	if (cardEls.some((el) => !content(el))) return false;
	if (cardEls.length >= 2) {
		const seenText = new Map<string, number>();
		for (const el of cardEls) {
			const t = content(el);
			if (t) seenText.set(t, (seenText.get(t) ?? 0) + 1);
		}
		if (seenText.size > 0 && [...seenText.values()].every((n) => n >= 2)) return false;
		if (cards.length > 0 && cardEls.length >= cards.length * 2) return false;
	}
	const items = all('article,li,[role="listitem"],[data-card],.card,.tile,' + controls);
	const used = new Set<Element>();
	return cards.every((card) => {
		const item = items.find((node) => {
			if (used.has(node) || !card.title || !content(node).includes(card.title)) return false;
			if (card.identity && !content(node).includes(card.identity)) return false;
			if (!card.action) return true;
			const buttons = node.matches(controls) ? [node] : Array.from(node.querySelectorAll(controls));
			return buttons.some((button) => visible(button) && content(button).includes(card.action));
		});
		if (!item) return false;
		used.add(item);
		return true;
	});
}
