import { expect, test, vi } from 'vitest';
import { createDesktopHomeReadingStore } from '../../../src/lib/stores/projects-sessions/desktopHomeReading.svelte';
import { createNativeHomeStore } from '../../../src/lib/stores/projects-sessions/nativeHome.svelte';
import type {
	HomeChatInput,
	OwnerHomeSnapshot
} from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { homeSnapshotCache } from '../../../../reports/src/utils/projects-sessions/homeSnapshotCache';

const snapshot: OwnerHomeSnapshot = {
	overview: { status: 'ready', projects: [], machines: [], liveSessions: 0 },
	agents: [],
	plans: [],
	scheduled: [],
	providers: { routines: null, quota: null }
};

test('a Home read that finishes after the signed-in account changes is dropped', async () => {
	let account = 'google:ada';
	const read = vi.fn(async () => snapshot);
	const home = createDesktopHomeReadingStore(
		() => account,
		() => ({ read })
	);
	home.start();
	const pending = home.read();
	account = 'google:other';
	await pending;
	expect(read).toHaveBeenCalledOnce();
	expect(home.home).toBeNull();
	expect(home.settled).toBe(false);
	home.stop();
});

function stubHomeStorage() {
	const stored = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored.get(key),
		setItem: (key: string, value: string) => stored.set(key, value)
	});
}

test('the shared Mac Home and dock refuse an answer after the cached question changes', async () => {
	stubHomeStorage();
	const input: HomeChatInput = {
		id: 'reply',
		kind: 'answer',
		itemId: 'task',
		agentId: 'agent',
		question: 'Ship this change?',
		text: 'Yes'
	};
	const ask = {
		itemId: input.itemId,
		agentId: input.agentId,
		agentName: 'Agent',
		title: 'Review',
		question: 'Ship this change?',
		options: [],
		since: '2026-11-29T10:00:00Z'
	};
	const current = { ...snapshot, openAsks: [{ ...ask, question: 'Defer this change?' }] };
	let restore: () => void = () => {};
	const pending = new Promise<void>((resolve) => (restore = resolve));
	const read = vi.fn(async () => {
		await pending;
		return current;
	});
	const send = vi.fn();
	homeSnapshotCache.save({
		account: 'google:ada',
		at: Date.now(),
		snapshot: { ...snapshot, openAsks: [ask] },
		controlled: []
	});
	const store = createNativeHomeStore(
		() => ({ read, send }),
		() => 'google:ada'
	);
	const stop = store.start();
	try {
		expect(store.home?.openAsks).toEqual([ask]);
		expect(store.freshness).toBe('Updating…');
		const action = store.send(input);
		expect(send).not.toHaveBeenCalled();
		restore();
		await expect(action).resolves.toEqual({ id: input.id, status: 'refused' });
		expect(send).not.toHaveBeenCalled();
		expect(store.home?.openAsks).toEqual(current.openAsks);
	} finally {
		restore();
		stop();
		vi.unstubAllGlobals();
	}
});

test('both native surfaces wire Schedules to the linked Home snapshot and receipt bridge', async () => {
	const { default: shell } =
		await import('../../../src/components/projects-sessions/DesktopHome.svelte?raw');
	expect(shell).toMatch(/reminders:\s*builtReminders/);
	expect(shell).toContain('...source.home.scheduled');
	expect(shell).toMatch(/source\.home\.overdue.*?\.filter\(\(?\w+\)?\s*=>\s*\w+\.recurring\)/);
	expect(shell).toContain('reminders={view.reminders}');
	expect(shell).toMatch(
		/<HubBuiltReminders[\s\S]*?send=\{source.send\}[^>]*receipt=\{source.receipt\}/
	);
});
