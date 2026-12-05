import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubListCard, {
	barWidth,
	listCardLabel,
	showsNewDot
} from '../../src/components/projects-sessions/hub-home/HubListCard.svelte';
import type { HubList, HubListItem } from '../../src/lib/projects-sessions/hub-home/hubLists.types';
import type { HubScope } from '../../src/lib/projects-sessions/hub-home/hubScope.types';

const NOW_MS = Date.parse('2026-11-30T10:00:00Z');
const noop = () => {};

const owner = { kind: 'owner' as const, id: 'me', name: 'You' };

const item = (index: number, overrides: Partial<HubListItem> = {}): HubListItem => ({
	id: `i${index}`,
	text: `Item ${index}`,
	done: false,
	order: index,
	createdAt: '2026-11-01T08:00:00.000Z',
	createdBy: owner,
	...overrides
});

const list = (overrides: Partial<HubList> = {}): HubList => ({
	id: 'groceries',
	name: 'Groceries',
	area: 'personal',
	ownerId: 'me',
	members: [{ actorId: 'me', role: 'owner', addedAt: '2026-11-01T08:00:00.000Z' }],
	sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
	showOnHome: true,
	homeOrder: 0,
	due: null,
	allowedAgentIds: [],
	items: [],
	createdAt: '2026-11-01T08:00:00.000Z',
	updatedAt: '2026-11-29T08:00:00.000Z',
	lastChangeText: 'Changed Sun 29 Nov',
	allDoneAt: null,
	...overrides
});

/** Groceries: 12 items, 5 done, two unseen from Family, due Sat 5 Dec, On Home. */
const groceries = (): HubList =>
	list({
		due: { dueAt: '2026-12-05T09:00:00.000Z', reminder: 'at-due', reminderAt: null },
		items: Array.from({ length: 12 }, (_, index) =>
			item(index, {
				done: index < 5,
				isNewForOwner: index >= 10,
				createdBy: index >= 10 ? { kind: 'agent', id: 'family', name: 'Family' } : owner
			})
		),
		lastChangeText: '2 new from Family'
	});

/** Delta invoice checklist: one item left and its due date has passed. */
const deltaInvoice = (): HubList =>
	list({
		id: 'delta',
		name: 'Delta invoice checklist',
		due: { dueAt: '2026-11-28T09:00:00.000Z', reminder: 'at-due', reminderAt: null },
		items: [item(0, { done: true }), item(1)],
		lastChangeText: 'Changed Sat 28 Nov'
	});

/** Cedar cleanup: nine items, all done. */
const cedar = (): HubList =>
	list({
		id: 'cedar',
		name: 'Cedar cleanup',
		showOnHome: false,
		items: Array.from({ length: 9 }, (_, index) => item(index, { done: true })),
		allDoneAt: '2026-11-29T18:00:00.000Z',
		lastChangeText: 'Changed Sun 29 Nov'
	});

const emptyList = (): HubList =>
	list({ id: 'empty', name: 'Weekend', items: [], lastChangeText: 'Add the first item' });

/** Renders one card on the server and returns its markup. */
const card = (target: HubList, scope: HubScope = 'personal'): string =>
	render(HubListCard, { props: { list: target, scope, nowMs: NOW_MS, onOpen: noop } }).body;

describe('HubListCard: the whole card is one control', () => {
	test('renders exactly one button and no inner inputs, forms or selects', () => {
		const body = card(groceries(), 'both');
		expect(body.match(/<button\b/g)?.length).toBe(1);
		expect(body).not.toMatch(/<input\b/);
		expect(body).not.toMatch(/<form\b/);
		expect(body).not.toMatch(/<select\b/);
	});

	test('the one control is labelled for the list and carries its id', () => {
		const body = card(groceries(), 'both');
		expect(body).toMatch(/<button[^>]*aria-label="Open Groceries"/);
		expect(body).toMatch(/<button[^>]*data-list-id="groceries"/);
		expect(body).toMatch(/<button[^>]*class="hl-card"/);
		expect(listCardLabel('Groceries')).toBe('Open Groceries');
	});

	test('nothing inside the control is a nested interactive element other than phrasing atoms', () => {
		const body = card(groceries(), 'both');
		const inner = body.slice(body.indexOf('<button'), body.lastIndexOf('</button>'));
		expect(inner).not.toMatch(/<(div|ul|li|p|h[1-6]|section|article)\b/);
	});
});

describe('HubListCard: the Groceries card in the Both view', () => {
	test('shows progress, On Home, the area tag, the due date, the new dot and the last change', () => {
		const body = card(groceries(), 'both');
		expect(body).toContain('5 of 12 done');
		expect(body).toContain('On Home');
		expect(body).toContain('Personal');
		expect(body).toContain('Sat 5 Dec');
		expect(body).toContain('aria-label="New items"');
		expect(body).toContain('2 new from Family');
		expect(body).toMatch(/class="hl-bar-fill" style="width: 42%"/);
	});

	test('the new dot is absent when no agent item is unseen', () => {
		expect(showsNewDot(groceries())).toBe(true);
		expect(showsNewDot(cedar())).toBe(false);
		expect(card(cedar(), 'both')).not.toContain('hl-new-dot');
	});
});

describe('HubListCard: the area tag follows the scope', () => {
	test('the Work/Personal tag shows only in the Both view', () => {
		const both = card(groceries(), 'both');
		expect(both).toMatch(/class="hs-area-tag" data-area="personal"/);
		const personal = card(groceries(), 'personal');
		expect(personal).not.toContain('hs-area-tag');
		const work = card(groceries(), 'work');
		expect(work).not.toContain('hs-area-tag');
	});
});

describe('HubListCard: due, done and empty states', () => {
	test('an overdue list shows a neutral Due now chip with no overdue wording', () => {
		const body = card(deltaInvoice());
		expect(body).toMatch(/class="hl-chip" data-tone="now">Due now</);
		expect(body).not.toMatch(/overdue/i);
	});

	test('a completed list shows All done and All 9 done', () => {
		const body = card(cedar());
		expect(body).toMatch(/class="hl-chip" data-tone="ok">All done</);
		expect(body).toContain('All 9 done');
		expect(body).not.toContain('On Home');
	});

	test('a brand-new empty list shows No items yet and Add the first item', () => {
		const body = card(emptyList());
		expect(body).toContain('No items yet');
		expect(body).toContain('Add the first item');
		expect(body).toMatch(/class="hl-bar-fill" style="width: 0%"/);
	});

	test('the progress bar width follows the done percentage', () => {
		expect(
			barWidth({
				done: 1,
				total: 4,
				remaining: 3,
				percent: 25,
				allDone: false,
				label: '',
				shortLabel: ''
			})
		).toBe('width: 25%');
	});
});
