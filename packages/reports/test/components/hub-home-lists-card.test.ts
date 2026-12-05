import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubHomeListsCard from '../../src/components/projects-sessions/hub-home/HubHomeListsCard.svelte';
import HubListChatReceiptCard from '../../src/components/projects-sessions/hub-home/HubListChatReceiptCard.svelte';
import type {
	HubList,
	HubListChatReceipt,
	HubListItem
} from '../../src/lib/projects-sessions/hub-home/hubLists.types';

/** Fixed mock clock from the Lists contract: 10:00 in Lisbon on 30 Nov 2026. */
const NOW = Date.parse('2026-11-30T10:00:00.000Z');
const NEXT_DAY = Date.parse('2026-12-01T10:00:00.000Z');
const actor = { kind: 'owner' as const, id: 'owner', name: 'Daniel' };

function items(done: number, total: number): HubListItem[] {
	return Array.from({ length: total }, (_, index) => ({
		id: `item-${index}`,
		text: `Item ${index + 1}`,
		done: index < done,
		order: index,
		createdAt: '2026-11-01T09:00:00.000Z',
		createdBy: actor
	}));
}

function list(overrides: Partial<HubList> & Pick<HubList, 'id' | 'name'>): HubList {
	return {
		area: 'personal',
		ownerId: 'owner',
		members: [],
		sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
		showOnHome: false,
		homeOrder: 0,
		due: null,
		allowedAgentIds: [],
		items: [],
		createdAt: '2026-11-01T09:00:00.000Z',
		updatedAt: '2026-11-29T09:00:00.000Z',
		lastChangeText: 'Changed',
		allDoneAt: null,
		...overrides
	};
}

/** Nine fixture lists: four are tracked on Home; Cedar is complete but off Home. */
const dueAt = (iso: string) => ({ dueAt: iso, reminder: 'at-due' as const, reminderAt: iso });
type Meta = [string, string, HubList['area'], number];
type Plain = [string, string, HubList['area'], number, number];
const home = (meta: Meta, [done, total]: [number, number], due: HubList['due'] = null) =>
	list({
		id: meta[0],
		name: meta[1],
		area: meta[2],
		homeOrder: meta[3],
		showOnHome: true,
		items: items(done, total),
		due
	});
const plain = ([id, name, area, done, total]: Plain) =>
	list({ id, name, area, items: items(done, total) });
const fixtureLists: HubList[] = [
	home(['groceries', 'Groceries', 'personal', 0], [5, 12], dueAt('2026-12-05T18:00:00.000Z')),
	home(['atlas', 'Atlas release checklist', 'work', 1], [7, 9], dueAt('2026-11-30T18:00:00.000Z')),
	home(['delta', 'Delta invoice checklist', 'work', 2], [3, 4], dueAt('2026-11-30T09:00:00.000Z')),
	home(['packing', 'Packing for the January visit', 'personal', 3], [3, 18], {
		dueAt: '2027-01-08T18:00:00.000Z',
		reminder: 'none',
		reminderAt: null
	}),
	plain(['repairs', 'Home repairs', 'personal', 2, 7]),
	plain(['birch', 'Birch beta feedback', 'work', 2, 14]),
	plain(['gifts', 'Gift ideas', 'personal', 0, 6]),
	plain(['books', 'Books to read', 'personal', 4, 11]),
	list({
		id: 'cedar',
		name: 'Cedar cleanup',
		area: 'work',
		items: items(9, 9),
		allDoneAt: '2026-11-20T09:00:00.000Z'
	})
];

const homeCard = (lists: HubList[], scope: 'work' | 'personal' | 'both', nowMs: number = NOW) =>
	render(HubHomeListsCard, {
		props: { lists, scope, nowMs, onOpenList: () => {}, onOpenAllLists: () => {} }
	}).body;

const receipt = (overrides: Partial<HubListChatReceipt>): HubListChatReceipt => ({
	id: 'receipt-1',
	agentId: 'family',
	agentName: 'Family',
	listId: 'groceries',
	listName: 'Groceries',
	area: 'personal',
	kind: 'added-items',
	itemIds: ['item-a', 'item-b'],
	itemTexts: ['Oat milk', 'Candles for Saturday'],
	createdAt: '2026-11-30T18:36:00.000Z',
	undone: false,
	...overrides
});

const receiptCard = (value: HubListChatReceipt) =>
	render(HubListChatReceiptCard, {
		props: { receipt: value, onUndo: () => {}, onOpenList: () => {} }
	}).body;

const hasInputs = (html: string) => /<(input|textarea|form)[\s>]/i.test(html);

describe('HubHomeListsCard: tracked lists follow the Work / Personal / Both switch', () => {
	test('both scope shows the four tracked lists with progress, area tags and Open Lists', () => {
		const html = homeCard(fixtureLists, 'both');
		expect(html).toContain('Open Lists');
		for (const name of [
			'Groceries',
			'Atlas release checklist',
			'Delta invoice checklist',
			'Packing for the January visit'
		]) {
			expect(html).toContain(name);
		}
		expect(html).toContain('5 of 12');
		expect(html).toContain('7 of 9');
		expect(html).toContain('3 of 4');
		expect(html).toContain('3 of 18');
		expect(html).not.toContain('Cedar cleanup');
		expect(html).not.toContain('Home repairs');
		expect(html).toContain('hs-area-tag');
	});

	test('due sub-lines use neutral wording: Due now, Due today and a day heading', () => {
		const html = homeCard(fixtureLists, 'both');
		expect(html).toContain('Due now');
		expect(html).toContain('Due today 18:00');
		expect(html).toContain('Due Fri 8 Jan');
		expect(html).not.toMatch(/overdue/i);
	});

	test('personal scope shows only Groceries and Packing without area tags', () => {
		const html = homeCard(fixtureLists, 'personal');
		expect(html).toContain('Groceries');
		expect(html).toContain('Packing for the January visit');
		expect(html).not.toContain('Atlas release checklist');
		expect(html).not.toContain('Delta invoice checklist');
		expect(html).not.toContain('hs-area-tag');
	});
});

describe('HubHomeListsCard: completed lists show All done until the end of the day', () => {
	const doneToday = list({
		id: 'done-today',
		name: 'Birthday shopping',
		showOnHome: true,
		items: items(4, 4),
		allDoneAt: '2026-11-30T09:30:00.000Z',
		updatedAt: '2026-11-30T09:30:00.000Z'
	});

	test('a list completed earlier today shows All done', () => {
		const html = homeCard([doneToday], 'personal', NOW);
		expect(html).toContain('Birthday shopping');
		expect(html).toContain('All done');
		expect(html).not.toContain('No lists on Home');
	});

	test('the next day the completed list is omitted from Home', () => {
		const html = homeCard([doneToday], 'personal', NEXT_DAY);
		expect(html).not.toContain('Birthday shopping');
		expect(html).toContain('No lists on Home');
	});
});

describe('HubListChatReceiptCard: Added to, New list and Ticked on receipts', () => {
	test('added-items receipt shows the list, the items, Undo and Open list with no inputs', () => {
		const html = receiptCard(receipt({}));
		expect(html).toContain('Added to Groceries');
		expect(html).toContain('2 items · 18:36');
		expect(html).toContain('Oat milk');
		expect(html).toContain('Candles for Saturday');
		expect(html).toContain('Undo');
		expect(html).toContain('Open list');
		expect(hasInputs(html)).toBe(false);
	});

	test('created-list receipt with no items shows area, no items yet and not on Home', () => {
		const html = receiptCard(
			receipt({
				kind: 'created-list',
				listId: 'packing',
				listName: 'Packing for the January visit',
				itemTexts: [],
				itemIds: []
			})
		);
		expect(html).toContain('New list: Packing for the January visit');
		expect(html).toContain('Personal · no items yet · not on Home');
		expect(html).toContain('Undo');
		expect(hasInputs(html)).toBe(false);
	});
});

describe('HubListChatReceiptCard: ticked items and the Undone state', () => {
	test('ticked-item receipt names the list and the ticked text', () => {
		const html = receiptCard(
			receipt({
				kind: 'ticked-item',
				itemTexts: ['Oat milk'],
				itemIds: ['item-a']
			})
		);
		expect(html).toContain('Ticked on Groceries');
		expect(html).toContain('Oat milk');
	});

	test('undone receipt shows Undone, hides Undo and keeps Open list', () => {
		const html = receiptCard(
			receipt({ kind: 'ticked-item', undone: true, itemTexts: ['Oat milk'] })
		);
		expect(html).toContain('Undone');
		expect(html).not.toMatch(/>Undo</);
		expect(html).toContain('Open list');
	});

	test('an undone created list hides both Undo and Open list', () => {
		const html = receiptCard(
			receipt({
				kind: 'created-list',
				undone: true,
				itemTexts: [],
				itemIds: [],
				listName: 'Gift ideas'
			})
		);
		expect(html).toContain('Undone');
		expect(html).not.toMatch(/>Undo</);
		expect(html).not.toContain('Open list');
	});
});
