import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { handOwnedItems } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthPanes';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { trackerHandSession } from '../../../src/utils/projects-sessions/trackerSessionNames';

const item = {
	id: 'abc123def4',
	title: 'Fix the   report export',
	owner: 'report session',
	project: 'harness',
	agent: null
};
const window = (session: string, name: string) => ({ session, window: name });
const host = 'harbor-mbp-2';
const healthNow = 1_800_000_000_000;
const healthSignal = new AbortController().signal;

test.each([
	['the full item id', window('abc123def4', 'zsh')],
	['the short id as a window name', window('work', 'abc123')],
	['the owner', window('Report  Session', 'zsh')],
	['a "Project: title" window', window('0', 'Harness: Fix the report export')]
])('a hand-launched session named by %s counts as open', (_label, open) => {
	expect(trackerHandSession([open], item)).toBe(true);
});

test('handOwnedItems marks only hand-named items, never managed or generic sessions', () => {
	const rows = [item] as unknown as TrackerItem[];
	const other = { ...item, id: 'xyz789abcd', title: 'Other work', owner: 'someone else' };
	const all = [...rows, other] as unknown as TrackerItem[];
	expect(handOwnedItems(all, [window('abc123def4', 'zsh')])).toEqual(new Set([item.id]));
	expect(handOwnedItems(all, [window('work', 'abc123')])).toEqual(new Set([item.id]));
	expect(handOwnedItems(all, [window('0', 'Harness: Fix the report export')])).toEqual(
		new Set([item.id])
	);
	expect(handOwnedItems(all, [window('auto-abc123-r4', 'Harness: Fix the report export')])).toEqual(
		new Set()
	);
	expect(handOwnedItems(all, [window('0', 'claude')])).toEqual(new Set());
	expect(handOwnedItems(all, undefined)).toEqual(new Set());
	expect(handOwnedItems(all, [])).toEqual(new Set());
});

test('managed run panes and ordinary shell names never hold an item', () => {
	const managed = window('auto-abc123-r4', 'Harness: Fix the report export');
	expect(trackerHandSession([managed], item)).toBe(false);
	expect(trackerHandSession([window('0', 'claude')], { ...item, owner: 'claude' })).toBe(false);
	expect(trackerHandSession([window('cos', 'zsh')], { ...item, owner: 'cos' })).toBe(false);
});

test('hand-launched window ownership prevents the recovery block; managed windows do not', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(database, host, {
			now: () => healthNow - 720_000
		});
		const items = new TrackerItemReadRepository(store.database);
		store.appendLocal({
			itemId: item.id,
			fields: {
				title: 'Manually owned item',
				status: 'in_progress',
				kind: 'task',
				computer: host
			}
		});
		const missing = expect.objectContaining({
			item_id: item.id,
			kind: 'missing',
			recover: false,
			blockReason: expect.stringContaining('No launch brief')
		});
		const read = (windows?: readonly { session: string; window: string }[]) =>
			readTrackerSessionHealth(store, items.list(), { panes: [], now: healthNow, windows });
		expect(read()).toContainEqual(missing);
		const tick = async (windows: readonly { session: string; window: string }[]) => {
			const rows = items.list();
			await applyTrackerSessionHealth(
				store,
				read(windows),
				{ now: healthNow, items: rows },
				healthSignal
			);
		};
		const manual = [{ session: item.id, window: 'zsh' }];
		expect(read(manual).filter((issue) => issue.item_id === item.id)).toEqual([]);
		await tick(manual);
		expect(items.getStored(item.id).status).toBe('in_progress');
		const managed = [{ session: `auto-${item.id.slice(0, 6)}-r9`, window: 'zsh' }];
		expect(read(managed)).toContainEqual(missing);
		await tick(managed);
		expect(items.getStored(item.id).status).toBe('blocked');
	} finally {
		database.close();
	}
});
