import { afterEach, expect, test, vi } from 'vitest';
import {
	homeSnapshotCache,
	homeSnapshotFreshness
} from '../../../src/utils/projects-sessions/homeSnapshotCache';
import type { OwnerHomeSnapshot } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';

afterEach(() => vi.unstubAllGlobals());

test('Home cache reads the last good display snapshot for only its account', () => {
	const storage = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key)
	});
	const snapshot: OwnerHomeSnapshot = {
		overview: { status: 'ready', projects: [], machines: [], liveSessions: 0 },
		agents: [],
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null }
	};
	const secret = 'ghp_012345678901234567890123456789';
	const display = { ...snapshot, authorization: secret };
	const lateReading = new Date(2026, 10, 29, 23, 7).getTime();
	const record = { account: 'ada', at: lateReading, snapshot: display, controlled: [] };
	expect(homeSnapshotCache.read('ada')).toBeNull();
	homeSnapshotCache.save(record);
	homeSnapshotCache.save({
		...record,
		at: lateReading + 60_000,
		snapshot: { ...snapshot, overview: { status: 'unavailable' } }
	});
	const restored = homeSnapshotCache.read('ada');
	expect(restored).toEqual({ ...record, snapshot });
	expect([...storage.values()][0]).not.toContain(secret);
	expect(homeSnapshotCache.read('grace')).toBeNull();
	homeSnapshotCache.clear('ada');
	expect(homeSnapshotCache.read('ada')).toBeNull();

	const clock = new Intl.DateTimeFormat(undefined, {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	expect(homeSnapshotFreshness(restored?.at ?? null, true)).toBe('Updating…');
	expect(homeSnapshotFreshness(restored?.at ?? null, false)).toBe(
		`As of ${clock.format(lateReading)}`
	);
	expect(homeSnapshotFreshness(null, false)).toBe('');
});
