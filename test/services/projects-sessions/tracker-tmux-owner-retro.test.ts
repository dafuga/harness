import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import {
	stallAlertKind,
	trackerStallFields
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

function world() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const now = Date.UTC(2026, 11, 21, 9, 35, 0);
	const runtime = stallRetroRuntime(database, () => now);
	const { store, items } = runtime;
	const seed = (id: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Item ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
	const act = async (id: string, verb: string, body?: object) => {
		const response = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'Chief of Staff' },
				body: JSON.stringify(body ?? {})
			})
		);
		expect(response.status, `${verb} ${id}`).toBe(200);
		return response.json();
	};
	const childrenOf = async (id: string) =>
		(await (
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json()) as { id: string; title: string; status: string; auto: string | null }[];
	const stallAlerts = (id: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			(alert) => alert.item_id === id && alert.kind === stallAlertKind
		);
	const stall = (id: string, kind: string, reason: string, identity: string) =>
		store.appendLocal({ itemId: id, fields: trackerStallFields(kind, reason, identity) });
	return { seed, act, childrenOf, stallAlerts, stall };
}

test('blocking with a live tmux owner suppresses retro and alert creation', async () => {
	const w = world();
	w.seed('kprajw');
	await w.act('kprajw', 'block', {
		reason: 'running hand-started in tmux cos-kprajw (Gemini Neon); no auto-launch'
	});
	expect(await w.childrenOf('kprajw')).toEqual([]);
	expect(w.stallAlerts('kprajw')).toEqual([]);
});

test('blocking with a live tmux owner closes open retro, clears stall alert, and suppresses late exits', async () => {
	const w = world();
	w.seed('2varxk');
	w.stall('2varxk', 'abandoned', 'Run #5220 was abandoned before startup', '5220');
	const before = await w.childrenOf('2varxk');
	expect(before).toHaveLength(1);
	expect(before[0].status).not.toBe('done');
	expect(w.stallAlerts('2varxk')).toHaveLength(1);

	await w.act('2varxk', 'block', {
		reason: 'running hand-started in tmux cos-2varxk (Gemini Neon); no auto-launch'
	});
	const after = await w.childrenOf('2varxk');
	expect(after).toHaveLength(1);
	expect(after[0]).toMatchObject({ status: 'done', auto: null });
	expect(w.stallAlerts('2varxk')).toEqual([]);

	w.stall('2varxk', 'abandoned', 'Run #5220 disappeared from tmux', '5221');
	w.stall('2varxk', 'failed', 'Earlier auto-run failed late', '5222');
	const final = await w.childrenOf('2varxk');
	expect(final).toHaveLength(1);
	expect(final[0].status).toBe('done');
	expect(w.stallAlerts('2varxk')).toEqual([]);
});

test('non-tmux block or failure mentioning tmux still creates a retro', async () => {
	const w = world();
	w.seed('norm01');
	await w.act('norm01', 'block', { reason: 'failed while running in tmux cos-other' });
	expect(await w.childrenOf('norm01')).toMatchObject([
		{ title: expect.stringContaining('Retro:') }
	]);
});
