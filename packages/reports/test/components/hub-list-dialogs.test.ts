import { expect, test } from 'vitest';
import HubListDueDialog, {
	buildDue,
	dueFormFrom,
	lisbonWallToIso
} from '../../src/components/projects-sessions/hub-home/HubListDueDialog.svelte';
import HubNewListDialog, {
	addAgent,
	canCreateList,
	chooseArea,
	initialDraft,
	removeAgent,
	submitNewList
} from '../../src/components/projects-sessions/hub-home/HubNewListDialog.svelte';
import { markup, noop } from './hub-agents-personal.fixture';
import type {
	HubList,
	HubListAgentOption
} from '../../src/lib/projects-sessions/hub-home/hubLists.types';

const agents: HubListAgentOption[] = [
	{ id: 'chores', name: 'Chores', area: 'personal' },
	{ id: 'dad', name: 'Dad', area: 'personal' },
	{ id: 'inbox', name: 'Inbox triage', area: 'work' }
];

const groceries: HubList = {
	id: 'groceries',
	name: 'Groceries',
	area: 'personal',
	ownerId: 'me',
	members: [],
	sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
	showOnHome: true,
	homeOrder: 0,
	due: null,
	allowedAgentIds: ['chores'],
	items: [],
	createdAt: '2026-11-30T10:00:00.000Z',
	updatedAt: '2026-11-30T10:00:00.000Z',
	lastChangeText: '',
	allDoneAt: null
};

test('a personal scope preselects Personal and its agents', () => {
	const draft = initialDraft(null, 'personal', agents);
	expect(draft.area).toBe('personal');
	expect(draft.agentIds).toEqual(['chores', 'dad']);
});

test('the Both scope starts with no area and cannot create a list, even with a name', () => {
	const draft = initialDraft(null, 'both', agents);
	expect(draft.area).toBeNull();
	expect(draft.agentIds).toEqual([]);
	expect(canCreateList({ ...draft, name: 'Trip' })).toBe(false);
	const body = markup(HubNewListDialog, {
		open: true,
		currentScope: 'both',
		agents,
		onSubmit: noop,
		onClose: noop
	});
	expect(body).toMatch(/<button[^>]*disabled[^>]*>Create list</);
	expect(body).not.toMatch(/aria-checked="true"[^>]*>(Work|Personal)</);
});

test('choosing an area selects its agents unless the user already changed them', () => {
	const fresh = initialDraft(null, 'both', agents);
	expect(chooseArea(fresh, agents, 'work').agentIds).toEqual(['inbox']);

	const customized = removeAgent(initialDraft(null, 'personal', agents), 'dad');
	expect(chooseArea(customized, agents, 'work').agentIds).toEqual(['chores']);
	expect(addAgent(customized, 'dad').agentIds).toEqual(['chores', 'dad']);
});

test('edit mode prefills the name, area, Show on Home, due date and agents', () => {
	const draft = initialDraft(groceries, 'both', agents);
	expect(draft).toMatchObject({
		name: 'Groceries',
		area: 'personal',
		showOnHome: true,
		agentIds: ['chores']
	});
	const body = markup(HubNewListDialog, {
		open: true,
		mode: 'edit',
		initialList: groceries,
		currentScope: 'both',
		agents,
		onSubmit: noop,
		onClose: noop
	});
	expect(body).toContain('Edit list');
	expect(body).toContain('value="Groceries"');
	expect(body).toMatch(/aria-checked="true"[^>]*>Personal</);
	expect(body).toContain('Save list');
});

test('a list is created only with a trimmed name and an area, and the payload is exact', async () => {
	const calls: unknown[] = [];
	const draft = { ...initialDraft(null, 'work', agents), name: '  Sprint notes ' };
	expect(await submitNewList(draft, (input) => void calls.push(input))).toBe(true);
	expect(calls).toEqual([
		{
			name: 'Sprint notes',
			area: 'work',
			showOnHome: true,
			due: null,
			allowedAgentIds: ['inbox']
		}
	]);
	expect(await submitNewList({ ...draft, name: '   ' }, () => void calls.push('x'))).toBe(false);
	expect(await submitNewList({ ...draft, name: '' }, () => void calls.push('x'))).toBe(false);
});

test('the Add a date button and the New list controls render without a due date', () => {
	const body = markup(HubNewListDialog, {
		open: true,
		currentScope: 'personal',
		agents,
		onSubmit: noop,
		onClose: noop
	});
	expect(body).toContain('Add a date');
	expect(body).toContain('Show on Home');
	expect(body).toContain('Add an agent');
	expect(body).toContain('aria-label="Remove Chores"');
});

test('a Lisbon wall-clock time becomes the right instant in winter and summer', () => {
	expect(lisbonWallToIso('2026-12-12', '09:00')).toBe('2026-12-12T09:00:00.000Z');
	expect(lisbonWallToIso('2026-07-01', '09:00')).toBe('2026-07-01T08:00:00.000Z');
});

test('the evening-before reminder is 18:00 Lisbon the day before, and no reminder is null', () => {
	const evening = buildDue('2026-12-12', '09:00', 'evening-before');
	expect(evening).toEqual({
		dueAt: '2026-12-12T09:00:00.000Z',
		reminder: 'evening-before',
		reminderAt: '2026-12-11T18:00:00.000Z'
	});
	expect(buildDue('2026-12-12', '09:00', 'none')?.reminderAt).toBeNull();
	expect(buildDue('', '09:00', 'at-due')).toBeNull();
});

test('an existing due date is read back in Lisbon time for editing', () => {
	const form = dueFormFrom(
		{ dueAt: '2026-07-01T08:00:00.000Z', reminder: 'at-due', reminderAt: null },
		true
	);
	expect(form).toEqual({ date: '2026-07-01', time: '09:00', reminder: 'at-due', showOnHome: true });
});

test('the due dialog shows date, time, the three presets, the Show on Home switch and Remove the date', () => {
	const body = markup(HubListDueDialog, {
		open: true,
		listName: 'Groceries',
		initialDue: { dueAt: '2026-12-12T09:00:00.000Z', reminder: 'none', reminderAt: null },
		showHomeToggle: true,
		onSave: noop,
		onClose: noop
	});
	expect(body).toContain('type="date"');
	expect(body).toContain('type="time"');
	expect(body).toContain('The evening before');
	expect(body).toContain('At the due time');
	expect(body).toContain('No reminder');
	expect(body).toContain('Show on Home');
	expect(body).toContain('Remove the date');
});

test('a new due dialog defaults to today at 09:00 with no Remove the date action or Show on Home switch', () => {
	const body = markup(HubListDueDialog, {
		open: true,
		listName: 'New list',
		initialDue: null,
		onSave: noop,
		onClose: noop
	});
	expect(body).not.toContain('Remove the date');
	expect(body).not.toContain('Show on Home');
	expect(body).toContain('value="09:00"');
});
