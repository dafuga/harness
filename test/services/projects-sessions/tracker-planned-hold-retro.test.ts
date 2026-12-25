import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { stallAlertKind } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const now = Date.UTC(2026, 11, 21, 21, 45, 0);

function world() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const runtime = stallRetroRuntime(db, () => now);
	const { store, items } = runtime;
	const seed = (id: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Task ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
	const block = async (id: string, body: object) => {
		const res = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/block`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'Chief of Staff' },
				body: JSON.stringify(body)
			})
		);
		expect(res.status).toBe(200);
	};
	const retros = async (id: string) =>
		(await (
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json()) as { id: string; title: string }[];
	const stallAlerts = (id: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			({ item_id, kind }) => item_id === id && kind === stallAlertKind
		);
	return { seed, block, retros, stallAlerts };
}

test('a planned hold blocked by Chief of Staff with a future recheck date creates no retro or stall alert', async () => {
	const w = world();
	w.seed('hold000001');
	const future = new Date(now + 4 * 60 * 60_000).toISOString();
	await w.block('hold000001', {
		reason: 'held until batch 1 finishes',
		owner: 'Chief of Staff',
		recheck: future
	});
	expect(await w.retros('hold000001')).toEqual([]);
	expect(w.stallAlerts('hold000001')).toEqual([]);
});

test('a block whose recheck date is already in the past still creates a retro', async () => {
	const w = world();
	w.seed('past000001');
	await w.block('past000001', {
		reason: 'held until batch 1 finishes',
		owner: 'Chief of Staff',
		recheck: new Date(now - 60_000).toISOString()
	});
	expect(await w.retros('past000001')).toHaveLength(1);
	expect(w.stallAlerts('past000001')).toHaveLength(1);
});

test('explicit planned-hold reasons like y4939v and q12nn3 create no retro or stall alert', async () => {
	const w = world();
	w.seed('y4939v6v0s');
	w.seed('q12nn3qs96');
	await w.block('y4939v6v0s', {
		reason: 'part of 70v4h3: the wiring step goes into the one-command build'
	});
	await w.block('q12nn3qs96', {
		reason: 'paused by Daniel: 70v4h3 takes these four pages over once the build command works'
	});
	expect(await w.retros('y4939v6v0s')).toEqual([]);
	expect(w.stallAlerts('y4939v6v0s')).toEqual([]);
	expect(await w.retros('q12nn3qs96')).toEqual([]);
	expect(w.stallAlerts('q12nn3qs96')).toEqual([]);
});

test('an unplanned block without a future recheck still creates a retro', async () => {
	const w = world();
	w.seed('real000001');
	await w.block('real000001', { reason: 'build failed with unhandled exception' });
	expect(await w.retros('real000001')).toHaveLength(1);
	expect(w.stallAlerts('real000001')).toHaveLength(1);
});
