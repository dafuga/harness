// @harness-uid u_be2o27agf7
import { hubPersonalWorkspaceNavigation } from '../../../src/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
import { expect, test, vi } from 'vitest';
import {
	defaultItemArea,
	filterByScope,
	parseHubScope,
	readStoredScope,
	scopedCount,
	showAreaTag,
	splitAreaCounts,
	writeStoredScope
} from '../../../src/lib/projects-sessions/hub-home/hubScope';
import type {
	HubArea,
	HubScopeStore
} from '../../../src/lib/projects-sessions/hub-home/hubScope.types';

const items: { id: string; area: HubArea }[] = [
	{ id: 'w1', area: 'work' },
	{ id: 'p1', area: 'personal' },
	{ id: 'w2', area: 'work' },
	{ id: 'p2', area: 'personal' }
];
const getArea = (item: { area: HubArea }) => item.area;

test('filters strictly to work, personal, or both', () => {
	const ids = (scope: Parameters<typeof filterByScope>[1]) =>
		filterByScope(items, scope, getArea).map((item) => item.id);
	expect(ids('work')).toEqual(['w1', 'w2']);
	expect(ids('personal')).toEqual(['p1', 'p2']);
	expect(ids('both')).toEqual(['w1', 'p1', 'w2', 'p2']);
});

test('filtering "both" returns a copy, so the caller cannot mutate the source list', () => {
	const copy = filterByScope(items, 'both', getArea);
	expect(copy).not.toBe(items);
	expect(copy).toEqual(items);
});

test('the area tag shows only in "both"', () => {
	expect(showAreaTag('both')).toBe(true);
	expect(showAreaTag('work')).toBe(false);
	expect(showAreaTag('personal')).toBe(false);
});

test('area counts give total, work, personal and a readable label', () => {
	const split = splitAreaCounts<{ area: HubArea }>(
		[{ area: 'work' }, { area: 'work' }, { area: 'work' }, { area: 'personal' }],
		(item) => item.area
	);
	expect(split).toEqual({ total: 4, work: 3, personal: 1, label: '3 work · 1 personal' });
});

test('area counts for an empty list are all zero', () => {
	expect(splitAreaCounts<{ area: HubArea }>([], getArea)).toEqual({
		total: 0,
		work: 0,
		personal: 0,
		label: '0 work · 0 personal'
	});
});

test('a new item takes the active area, and "both" leaves the choice to the person', () => {
	expect(defaultItemArea('work')).toBe('work');
	expect(defaultItemArea('personal')).toBe('personal');
	expect(defaultItemArea('both')).toBeNull();
});

test('a tile or badge counts its own area, or the sum in "both"', () => {
	const split = { work: 2, personal: 3 };
	expect(scopedCount(split, 'work')).toBe(2);
	expect(scopedCount(split, 'personal')).toBe(3);
	expect(scopedCount(split, 'both')).toBe(5);
});

test('a stored scope is read back only when it is a known scope, otherwise "both"', () => {
	expect(parseHubScope('personal')).toBe('personal');
	expect(parseHubScope('work')).toBe('work');
	expect(parseHubScope('invalid')).toBe('both');
	expect(parseHubScope(undefined)).toBe('both');
	expect(parseHubScope(42)).toBe('both');
});

function fakeStore(
	initial: Record<string, string> = {}
): HubScopeStore & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		}
	};
}

test('the scope is remembered per person', () => {
	const store = fakeStore();
	writeStoredScope(store, 'user-a', 'personal');
	writeStoredScope(store, 'user-b', 'work');
	expect(readStoredScope(store, 'user-a')).toBe('personal');
	expect(readStoredScope(store, 'user-b')).toBe('work');
	expect(readStoredScope(store, 'user-c')).toBe('both');
});

test('missing or blocked storage falls back to "both" without throwing', () => {
	expect(readStoredScope(null, 'user-a')).toBe('both');
	expect(() => writeStoredScope(null, 'user-a', 'work')).not.toThrow();
	const blocked: HubScopeStore = {
		getItem: () => {
			throw new Error('storage blocked');
		},
		setItem: () => {
			throw new Error('storage blocked');
		}
	};
	expect(readStoredScope(blocked, 'user-a')).toBe('both');
	expect(() => writeStoredScope(blocked, 'user-a', 'work')).not.toThrow();
});

test('a corrupted stored value is sanitized to "both"', () => {
	const store = fakeStore({ 'harness.hub.scope.user-a': 'banana' });
	expect(readStoredScope(store, 'user-a')).toBe('both');
});

test('workspace scope follows the signed-in account across switches and reloads', () => {
	const store = fakeStore({ 'harness.hub.scope.owner': 'work' });
	vi.stubGlobal('localStorage', store);
	try {
		let account = 'a';
		let snapshot: 'both' | undefined;
		const mount = () =>
			hubPersonalWorkspaceNavigation(
				() => snapshot,
				async () => {},
				() => account
			);
		const workspace = mount();
		expect(workspace.state.scope).toBe('both');
		workspace.changeScope('personal');
		snapshot = 'both';
		expect(workspace.state.scope).toBe('personal');
		expect(mount().state.scope).toBe('personal');
		account = 'b';
		expect(workspace.state.scope).toBe('both');
		workspace.changeScope('work');
		account = 'a';
		expect(workspace.state.scope).toBe('personal');
		expect(readStoredScope(store, 'b')).toBe('work');
	} finally {
		vi.unstubAllGlobals();
	}
});

test('switching scope dismisses details, chat and replies from the previous area', () => {
	const workspace = hubPersonalWorkspaceNavigation(
		() => undefined,
		async () => {}
	);
	workspace.openAgentDetail('personal-agent');
	workspace.changeScope('work');
	expect(workspace.state.detailAgentId).toBeNull();
	workspace.state.chatAgentId = 'work-agent';
	workspace.state.homeReplyId = 'work-reply';
	workspace.changeScope('personal');
	expect(workspace.state.chatAgentId).toBeNull();
	expect(workspace.state.homeReplyId).toBeNull();
	expect(workspace.state.chosenPage).toBe('agents');
});

test('search replaces overlays, selects the exact item again and clears it on navigation', () => {
	const w = hubPersonalWorkspaceNavigation(
		() => undefined,
		async () => {}
	);
	w.state.chatAgentId = 'old';
	w.searchActions.openTask('t1');
	expect(w.state.chatAgentId).toBeNull();
	expect(w.state.chosenPage).toBe('tasks');
	const first = w.state.target;
	expect(first).toEqual({ kind: 'task', id: 't1' });
	w.searchActions.openTask('t1');
	expect(w.state.target).not.toBe(first);
	w.searchActions.openJob('j1');
	expect(w.state.chosenPage).toBe('reminders');
	expect(w.state.target).toEqual({ kind: 'job', id: 'j1' });
	w.navigate('settings');
	expect(w.state.target).toBeNull();
	w.searchActions.openReminder('r1');
	expect(w.state.target).toEqual({ kind: 'reminder', id: 'r1' });
	w.searchActions.openAgent('a1');
	expect(w.state.target).toBeNull();
	expect(w.state.detailAgentId).toBe('a1');
});
