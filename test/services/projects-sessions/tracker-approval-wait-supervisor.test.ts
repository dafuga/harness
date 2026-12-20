import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import type { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../../src/services/projects-sessions/TrackerSupervisorService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const DESIGN = 'dsgn0001';
const BUILD = 'bld00001';

function supervisorWorld() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	let now = Date.UTC(2026, 11, 20, 12, 0, 0);
	const { store, items } = stallRetroRuntime(database, () => now);
	for (const id of [DESIGN, BUILD]) {
		store.appendLocal({
			itemId: id,
			fields: { title: id, kind: 'task', project: 'harness', computer: 'daniel-primary-mbp' }
		});
	}
	const act = async (id: string, verb: string, body: object, actor = 'Chief of Staff') => {
		now += 60_000;
		const res = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: { 'x-tracker-as': actor },
				body: JSON.stringify(body)
			})
		);
		expect(res.status).toBe(200);
	};
	const runtime = {
		role: 'hub',
		store,
		now: () => now,
		backups: {},
		runLinks: async () => undefined
	} as unknown as TrackerNativeRuntimeService;
	const runOnce = async (ownsChief: boolean) => {
		const abort = new AbortController();
		await new TrackerSupervisorService(runtime, {
			intervalMs: 5,
			ownsJob: (job) => (job === 'chief' ? ownsChief : true),
			ticks: { notifications: async () => abort.abort() }
		}).run(abort.signal);
	};
	return {
		store,
		act,
		runOnce,
		alerts: () => Object.values(readWatchdogAlerts(store)).filter((a) => a.item_id === BUILD)
	};
}

test('the supervisor skips approval prompts while another owner holds chief', async () => {
	const w = supervisorWorld();
	await w.act(BUILD, 'block', { on: DESIGN, approval: true, owner: 'Priorities manager' });
	await w.act(DESIGN, 'answer', { answer: 'Approved.' });
	await w.runOnce(false);
	expect(w.alerts()).toEqual([]);
	await w.runOnce(true);
	expect(w.alerts()).toMatchObject([{ kind: 'approval-released' }]);
});

test('a blocked item with blocked_on and null blocked_reason does not abort approval prompts', async () => {
	const w = supervisorWorld();
	w.store.appendLocal({
		itemId: 'nullrsn1',
		fields: {
			title: 'Null reason blocker',
			kind: 'task',
			status: 'blocked',
			blocked_on: DESIGN,
			blocked_reason: null
		}
	});
	await w.act(BUILD, 'block', { on: DESIGN, approval: true, owner: 'Chief of Staff' });
	await w.act(DESIGN, 'answer', { answer: 'Approved.' });
	await w.runOnce(true);
	expect(w.alerts()).toMatchObject([{ kind: 'approval-released' }]);
});
