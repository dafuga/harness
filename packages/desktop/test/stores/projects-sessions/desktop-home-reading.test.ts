import { expect, test, vi } from 'vitest';
import { createDesktopHomeReadingStore } from '../../../src/lib/stores/projects-sessions/desktopHomeReading.svelte';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { DesktopBridge } from '../../../src/models/development-tooling/DesktopBridge.types';

test('a Home read that finishes after the signed-in account changes is dropped', async () => {
	let account = 'google:ada';
	const snapshot: OwnerHomeSnapshot = {
		overview: { status: 'ready', projects: [], machines: [], liveSessions: 0 },
		agents: [],
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null }
	};
	const read = vi.fn(async () => snapshot);
	const bridge = { homeSnapshot: read } as unknown as DesktopBridge;
	const home = createDesktopHomeReadingStore(
		() => account,
		() => bridge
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
