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
	const code = 'MOCK-1234';
	const secret = 'ghp_012345678901234567890123456789';
	const liveOverview = cacheFixtureOverview();
	const display = {
		...snapshot,
		authorization: secret,
		liveOverview: {
			...liveOverview,
			machines: [
				{
					...liveOverview.machines[0],
					signIns: [
						{
							id: '97e31b08-6211-40df-81ba-e0acb6ac5300',
							state: 'waiting' as const,
							provider: 'codex' as const,
							code,
							expiresAt: '2026-11-29T16:01:00.000Z'
						}
					]
				}
			]
		}
	};
	snapshot.liveOverview = liveOverview;
	const record = { account: 'ada', at: 42, snapshot: display, controlled: [] };
	expect(homeSnapshotCache.read('ada')).toBeNull();
	homeSnapshotCache.save(record);
	homeSnapshotCache.save({
		...record,
		snapshot: { ...snapshot, overview: { status: 'unavailable' } }
	});
	expect(homeSnapshotCache.read('ada')).toEqual({ ...record, snapshot });
	expect([...storage.values()][0]).not.toContain(secret);
	expect([...storage.values()][0]).not.toContain(code);
	expect(homeSnapshotCache.read('grace')).toBeNull();
	homeSnapshotCache.clear('ada');
	expect(homeSnapshotCache.read('ada')).toBeNull();
});

test('formats a retained reading using the local clock', () => {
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

function cacheFixtureOverview(): NonNullable<OwnerHomeSnapshot['liveOverview']> {
	return {
		readAt: '2026-11-29T16:00:00.000Z',
		projects: [],
		hiddenRuns: 0,
		omittedRows: 0,
		machines: [{ name: 'dcnuc3', status: 'offline' }]
	};
}
