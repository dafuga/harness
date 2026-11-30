import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubListsPage, {
	listsEmptyKind,
	otherAreaSentence,
	visibleListsForScope
} from '../../src/components/projects-sessions/hub-home/HubListsPage.svelte';
import type { HubList, HubListItem } from '../../src/lib/projects-sessions/hub-home/hubLists.types';
import type { HubScope } from '../../src/lib/projects-sessions/hub-home/hubScope.types';

const NOW_MS = Date.parse('2026-11-30T10:00:00Z');
const noop = () => {};

const owner = { kind: 'owner' as const, id: 'me', name: 'You' };

const item = (index: number, done: boolean): HubListItem => ({
	id: `i${index}`,
	text: `Item ${index}`,
	done,
	order: index,
	createdAt: '2026-11-01T08:00:00.000Z',
	createdBy: owner
});

type ListSpec = {
	id: string;
	name: string;
	area: 'work' | 'personal';
	total: number;
	done: number;
} & Partial<HubList>;

/** Builds a list from its spec: `total` items, `done` of them ticked, then any other fields. */
const make = ({ total, done, ...fields }: ListSpec): HubList => ({
	ownerId: 'me',
	members: [{ actorId: 'me', role: 'owner', addedAt: '2026-11-01T08:00:00.000Z' }],
	sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
	showOnHome: false,
	homeOrder: 99,
	due: null,
	allowedAgentIds: [],
	items: Array.from({ length: total }, (_, index) => item(index, index < done)),
	createdAt: '2026-11-01T08:00:00.000Z',
	updatedAt: '2026-11-29T08:00:00.000Z',
	lastChangeText: 'Changed Sun 29 Nov',
	allDoneAt: null,
	...fields
});

/** The nine PR #679 fixtures: four on Home, 55 items left in total. */
const FIXTURE_SPECS: ListSpec[] = [
	{
		id: 'groceries',
		name: 'Groceries',
		area: 'personal',
		total: 12,
		done: 5,
		showOnHome: true,
		homeOrder: 0
	},
	{
		id: 'atlas',
		name: 'Atlas release checklist',
		area: 'work',
		total: 9,
		done: 7,
		showOnHome: true,
		homeOrder: 1
	},
	{
		id: 'delta',
		name: 'Delta invoice checklist',
		area: 'work',
		total: 4,
		done: 3,
		showOnHome: true,
		homeOrder: 2
	},
	{
		id: 'packing',
		name: 'Packing for the January visit',
		area: 'personal',
		total: 18,
		done: 3,
		showOnHome: true,
		homeOrder: 3
	},
	{
		id: 'home-repairs',
		name: 'Home repairs',
		area: 'personal',
		total: 7,
		done: 2,
		updatedAt: '2026-11-29T08:00:00.000Z'
	},
	{
		id: 'birch',
		name: 'Birch beta feedback',
		area: 'work',
		total: 14,
		done: 2,
		updatedAt: '2026-11-29T12:00:00.000Z'
	},
	{
		id: 'gift',
		name: 'Gift ideas',
		area: 'personal',
		total: 6,
		done: 0,
		updatedAt: '2026-11-28T08:00:00.000Z'
	},
	{
		id: 'books',
		name: 'Books to read',
		area: 'personal',
		total: 11,
		done: 4,
		updatedAt: '2026-11-27T08:00:00.000Z'
	},
	{
		id: 'cedar',
		name: 'Cedar cleanup',
		area: 'work',
		total: 9,
		done: 9,
		allDoneAt: '2026-11-29T18:00:00.000Z'
	}
];

const fixtureLists = (): HubList[] => FIXTURE_SPECS.map(make);

const personalOnly = (): HubList[] => fixtureLists().filter((list) => list.area === 'personal');

/** Renders the page on the server and returns its markup. */
const page = (
	lists: HubList[],
	scope: HubScope = 'both',
	extra: Record<string, unknown> = {}
): string =>
	render(HubListsPage, {
		props: { lists, scope, nowMs: NOW_MS, onOpenList: noop, onNewList: noop, ...extra }
	}).body;

/** The list ids in the order their cards render. */
const cardOrder = (body: string): string[] =>
	[...body.matchAll(/data-list-id="([^"]+)"/g)].map((match) => match[1]);

describe('HubListsPage: summary line and card order', () => {
	test('the Both view counts all nine lists and the New list action is there', () => {
		const body = page(fixtureLists(), 'both');
		expect(body).toContain('9 lists · 4 on Home · 55 items left');
		expect(body).toMatch(/<button[^>]*>\s*New list\s*<\/button>/);
	});

	test('cards run Home, then recent, then all-done, so Cedar cleanup comes last', () => {
		const order = cardOrder(page(fixtureLists(), 'both'));
		expect(order.slice(0, 4)).toEqual(['groceries', 'atlas', 'delta', 'packing']);
		expect(order[order.length - 1]).toBe('cedar');
		expect(order).toHaveLength(9);
	});

	test('the summary line counts only what the Work tab shows', () => {
		const body = page(fixtureLists(), 'work');
		expect(body).toContain('4 lists · 2 on Home · 15 items left');
		expect(cardOrder(body)).toEqual(['atlas', 'delta', 'birch', 'cedar']);
	});

	test('the Personal tab shows only personal cards and their own counts', () => {
		const body = page(fixtureLists(), 'personal');
		expect(body).toContain('5 lists · 2 on Home · 40 items left');
		expect(cardOrder(body)).toEqual(['groceries', 'packing', 'home-repairs', 'gift', 'books']);
	});

	test('visibleListsForScope leaves out deleted lists', () => {
		const lists = [
			...fixtureLists(),
			make({ id: 'gone', name: 'Gone', area: 'work', total: 2, done: 0, deletedAt: 'x' })
		];
		expect(visibleListsForScope(lists, 'work').map((list) => list.id)).not.toContain('gone');
	});
});

describe('HubListsPage: empty states', () => {
	test('no lists at all shows the global empty state and a New list button', () => {
		const body = page([], 'both');
		expect(body).toContain('No lists yet');
		expect(body).toContain('Keep anything you want to tick off');
		expect(body).toMatch(/<button[^>]*>\s*New list\s*<\/button>/);
		expect(body).not.toContain('hl-grid');
		expect(listsEmptyKind([], 'both')).toBe('global');
	});

	test('Personal lists only, in the Work tab, shows the single-tab empty state', () => {
		const body = page(personalOnly(), 'work');
		expect(body).toContain('No work lists');
		expect(body).toContain('Your 5 personal lists are under Personal or Both.');
		expect(body).toMatch(/<button[^>]*>\s*New work list\s*<\/button>/);
		expect(body).not.toContain('hl-grid');
		expect(listsEmptyKind(personalOnly(), 'work')).toBe('tab');
	});

	test('the switch button appears only when onSwitchScope is provided', () => {
		expect(page(personalOnly(), 'work')).not.toContain('Show Personal');
		const withSwitch = page(personalOnly(), 'work', { onSwitchScope: noop });
		expect(withSwitch).toContain('Show Personal');
	});

	test('the sentence uses the singular for one list', () => {
		expect(otherAreaSentence(1, 'work')).toBe('Your 1 personal list is under Personal or Both.');
		expect(otherAreaSentence(3, 'personal')).toBe('Your 3 work lists are under Work or Both.');
	});
});

describe('HubListsPage: offline and deleted-list banners', () => {
	test('offline shows a status notice and disables New list', () => {
		const body = page(fixtureLists(), 'both', { offline: true });
		expect(body).toMatch(/role="status"[^>]*>[^<]*Offline/);
		expect(body).toMatch(/<button[^>]*disabled[^>]*>\s*New list\s*<\/button>/);
	});

	test('online shows no offline notice and an enabled New list', () => {
		const body = page(fixtureLists(), 'both', { offline: false });
		expect(body).not.toContain('Offline');
		expect(body).not.toMatch(/<button[^>]*disabled[^>]*>\s*New list/);
	});

	test('a deleted-list banner shows the name and an Undo button', () => {
		const body = page(fixtureLists(), 'both', {
			deletedListBanner: { listName: 'Groceries', onUndo: noop }
		});
		expect(body).toMatch(/role="status"[^]*?Deleted (&quot;|")Groceries(&quot;|")/);
		expect(body).toMatch(/<button[^>]*class="hl-undo"[^>]*>\s*Undo\s*<\/button>/);
	});

	test('no banner renders when deletedListBanner is null', () => {
		expect(page(fixtureLists(), 'both')).not.toContain('hl-undo');
	});
});
