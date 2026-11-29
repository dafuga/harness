import { afterEach, expect, test, vi } from 'vitest';
import {
	clearHomeSnapshotCache,
	homeSnapshotFreshness,
	readHomeSnapshotCache,
	saveHomeSnapshotCache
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
	const record = { account: 'ada', at: 42, snapshot: display, controlled: [] };
	expect(readHomeSnapshotCache('ada')).toBeNull();
	saveHomeSnapshotCache(record);
	saveHomeSnapshotCache({
		...record,
		snapshot: { ...snapshot, overview: { status: 'unavailable' } }
	});
	expect(readHomeSnapshotCache('ada')).toEqual({ ...record, snapshot });
	expect([...storage.values()][0]).not.toContain(secret);
	expect(readHomeSnapshotCache('grace')).toBeNull();
	clearHomeSnapshotCache('ada');
	expect(readHomeSnapshotCache('ada')).toBeNull();

	const lateReading = new Date(2026, 10, 29, 23, 7).getTime();
	const clock = new Intl.DateTimeFormat(undefined, {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	expect(homeSnapshotFreshness(lateReading, true)).toBe('Updating…');
	expect(homeSnapshotFreshness(lateReading, false)).toBe(`As of ${clock.format(lateReading)}`);
	expect(homeSnapshotFreshness(null, false)).toBe('');
});
