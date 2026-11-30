// @harness-uid u_hl52fixtur
import type {
	HubList,
	HubListArea,
	HubListChatReceipt,
	HubListDue,
	HubListItem,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** Fixed clock for every fixture timestamp, so mock output is identical on each run. */
export const LISTS_MOCK_NOW_ISO = '2026-11-30T10:00:00.000Z';

const CREATED_AT = '2026-10-20T09:00:00.000Z';
const DONE_AT = '2026-11-29T20:00:00.000Z';
const FAMILY_ITEM_AT = '2026-11-30T09:40:00.000Z';

interface ListSpec {
	id: string;
	name: string;
	area: HubListArea;
	/** 1-based position on Home, or 0 when the list is not on Home. */
	homeOrder: number;
	due?: HubListDue;
	agents: string[];
	/** Item texts joined by '|'. The first `done` are ticked; the last `familyNew` came from Family. */
	texts: string;
	done: number;
	familyNew?: number;
	updatedAt: string;
	lastChangeText: string;
	allDoneAt?: string;
}

const atDue = (iso: string): HubListDue => ({ dueAt: iso, reminder: 'at-due', reminderAt: iso });

/** The 9 PR #679 lists (ListsDesktop.html and ListsPersonalDesktop.html), in design order. */
const SPECS: ListSpec[] = [
	{
		id: 'groceries',
		name: 'Groceries',
		area: 'personal',
		homeOrder: 1,
		due: {
			dueAt: '2026-12-05T10:00:00.000Z',
			reminder: 'evening-before',
			reminderAt: '2026-12-04T18:00:00.000Z'
		},
		agents: ['family', 'chores'],
		texts:
			'Milk|Rice|Tomatoes|Yoghurt|Onions|Bread|Eggs|Coffee|Bananas|Chicken thighs|Oat milk|Candles for Saturday',
		done: 5,
		familyNew: 2,
		updatedAt: '2026-11-30T09:40:00.000Z',
		lastChangeText: '2 new from Family'
	},
	{
		id: 'atlas-release',
		name: 'Atlas release checklist',
		area: 'work',
		homeOrder: 2,
		due: atDue('2026-11-30T18:00:00.000Z'),
		agents: ['atlas', 'chief-of-staff'],
		texts:
			'Freeze build|Run smoke suite|Draft release notes|Confirm rollback plan|Notify support|Tag release|Check dashboards|Post changelog|Close release ticket',
		done: 7,
		updatedAt: '2026-11-30T09:05:00.000Z',
		lastChangeText: 'Atlas ticked 2 today'
	},
	{
		id: 'delta-invoice',
		name: 'Delta invoice checklist',
		area: 'work',
		homeOrder: 3,
		due: atDue('2026-11-30T09:00:00.000Z'),
		agents: ['delta', 'chief-of-staff'],
		texts: 'Pull timesheets|Check PO number|Send invoice|File receipt',
		done: 3,
		updatedAt: '2026-11-30T09:12:00.000Z',
		lastChangeText: 'Changed today 09:12'
	},
	{
		id: 'packing-january',
		name: 'Packing for the January visit',
		area: 'personal',
		homeOrder: 4,
		agents: ['family'],
		texts:
			'Passport|Charger|Warm socks|Rain jacket|Toothbrush|Medication|Glasses case|Scarf|Gloves|Hat|Walking shoes|Adapter|Snacks|Notebook|Headphones|Swimsuit|Umbrella|Small bag',
		done: 3,
		updatedAt: '2026-11-29T18:20:00.000Z',
		lastChangeText: 'Changed Sun 29 Nov'
	},
	{
		id: 'home-repairs',
		name: 'Home repairs',
		area: 'personal',
		homeOrder: 0,
		agents: ['chores'],
		texts:
			'Fix hallway tap|Replace bulb|Patch wall|Service boiler|Clean gutters|Tighten shelf|Check smoke alarm',
		done: 2,
		updatedAt: '2026-11-28T11:00:00.000Z',
		lastChangeText: 'Chores added 1'
	},
	{
		id: 'birch-beta',
		name: 'Birch beta feedback',
		area: 'work',
		homeOrder: 0,
		agents: ['birch'],
		texts:
			'Login bug repro|Onboarding notes|Export feedback|Pricing question|Dark mode review|Crash on upload|Invite flow copy|Survey follow-up|Mobile layout|Search speed|Notifications tone|Billing email|Feature wishlist|Thank-you notes',
		done: 2,
		updatedAt: '2026-11-27T16:00:00.000Z',
		lastChangeText: 'Birch added 3 this week'
	},
	{
		id: 'gift-ideas',
		name: 'Gift ideas',
		area: 'personal',
		homeOrder: 0,
		agents: ['family'],
		texts: 'Books for Camille|Plant for Henri|Board game|Cooking class|Candle set|Photo book',
		done: 0,
		updatedAt: '2026-11-24T12:00:00.000Z',
		lastChangeText: 'Changed Tue 24 Nov'
	},
	{
		id: 'books-to-read',
		name: 'Books to read',
		area: 'personal',
		homeOrder: 0,
		agents: ['family'],
		texts:
			'The Overstory|Piranesi|Sea of Tranquility|Braiding Sweetgrass|Klara and the Sun|The Remains of the Day|Middlemarch|Kindred|Station Eleven|The Dispossessed|A Psalm for the Wild-Built',
		done: 4,
		updatedAt: '2026-11-18T19:00:00.000Z',
		lastChangeText: 'Changed Wed 18 Nov'
	},
	{
		id: 'cedar-cleanup',
		name: 'Cedar cleanup',
		area: 'work',
		homeOrder: 0,
		agents: ['cedar'],
		texts:
			'Sort cables|Clear desk|Recycle boxes|Wipe surfaces|Clean fridge|Empty drawers|Dust shelves|Vacuum rug|Bin bags out',
		done: 9,
		updatedAt: '2026-11-30T08:30:00.000Z',
		lastChangeText: 'Finished Mon 30 Nov',
		allDoneAt: '2026-11-30T08:30:00.000Z'
	}
];

function buildItem(spec: ListSpec, text: string, index: number, ownerId: string): HubListItem {
	const owner = { kind: 'owner' as const, id: ownerId, name: 'You' };
	const familyFrom = spec.texts.split('|').length - (spec.familyNew ?? 0);
	const fromFamily = index >= familyFrom;
	const done = index < spec.done;
	return {
		id: `${spec.id}-i${index + 1}`,
		text,
		done,
		order: index,
		createdAt: fromFamily ? FAMILY_ITEM_AT : CREATED_AT,
		createdBy: fromFamily ? { kind: 'agent', id: 'family', name: 'Family' } : owner,
		doneAt: done ? DONE_AT : null,
		doneBy: done ? owner : null,
		...(fromFamily ? { isNewForOwner: true } : {})
	};
}

function buildList(spec: ListSpec, ownerId: string): HubList {
	return {
		id: spec.id,
		name: spec.name,
		area: spec.area,
		ownerId,
		members: [{ actorId: ownerId, name: 'You', role: 'owner', addedAt: CREATED_AT }],
		sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
		showOnHome: spec.homeOrder > 0,
		homeOrder: spec.homeOrder,
		due: spec.due ? { ...spec.due } : null,
		allowedAgentIds: [...spec.agents],
		items: spec.texts.split('|').map((text, index) => buildItem(spec, text, index, ownerId)),
		createdAt: CREATED_AT,
		updatedAt: spec.updatedAt,
		lastChangeText: spec.lastChangeText,
		allDoneAt: spec.allDoneAt ?? null
	};
}

/** The Family receipt that Groceries shows: its two new items can be undone from the chat. */
function familyReceipt(): HubListChatReceipt {
	return {
		id: 'receipt-family-groceries',
		agentId: 'family',
		agentName: 'Family',
		listId: 'groceries',
		listName: 'Groceries',
		area: 'personal',
		kind: 'added-items',
		itemIds: ['groceries-i11', 'groceries-i12'],
		itemTexts: ['Oat milk', 'Candles for Saturday'],
		createdAt: FAMILY_ITEM_AT,
		undone: false
	};
}

/** Fresh, deterministic PR 679 fixture: 9 lists, 4 on Home, 55 items left. Every call returns new objects. */
export function createListsMockFixture(ownerId = 'owner'): HubListsSnapshot {
	return {
		mock: true,
		revision: 0,
		nowIso: LISTS_MOCK_NOW_ISO,
		lists: SPECS.map((spec) => buildList(spec, ownerId)),
		receipts: [familyReceipt()]
	};
}
