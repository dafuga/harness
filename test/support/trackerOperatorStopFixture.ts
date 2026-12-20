import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerCosRound } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerHubMessageDelivery } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHubMessages';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort.types';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { trackerStallFields } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { hubSessionMessages } from '../../src/utils/projects-sessions/hubSessionMessages';
import { seedEndedReceipt } from './trackerSessionRecoveryFixture';
import { stallRetroRuntime } from './trackerStallRetrosFixture';

export async function verifyOperatorStopRetainsHoldWithoutRetro(itemId: string) {
	const now = Date.UTC(2026, 11, 19, 17, 7, 38);
	const { hub, spoke, spokeDb } = openHubAndSpoke(now, now - 17_000);
	const spokeItems = new TrackerItemReadRepository(spokeDb, () => now);
	spoke.appendLocal({
		itemId,
		fields: {
			title: 'Synthetic DetailPanel task',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			auto: 'old-token',
			schedule_never: 1,
			schedule_off: 1,
			schedule_hold_reason: 'Run stopped by operator'
		}
	});
	seedEndedReceipt(spokeDb, {
		itemId,
		now: now - 17_000,
		outcome: 'abandoned',
		reason: 'stopped by operator'
	});
	const rows = spokeItems.list();
	await applyTrackerSessionHealth(
		spoke,
		readTrackerSessionHealth(spoke, rows, { panes: [], now }),
		{ now, items: rows },
		new AbortController().signal
	);
	const expected = {
		status: 'open',
		auto: null,
		schedule_off: true,
		schedule_hold: { reason: 'Never auto-launch', until: null }
	};
	expect(spokeItems.getStored(itemId)).toMatchObject({ ...expected, blocked_reason: null });
	hub.store.applyOps(spoke.opsSince(0, 50));
	expect(await hubRead(hub.items, `?status=all&parent=${itemId}`)).toEqual([]);
	expect(await hubRead(hub.items, `/${itemId}`)).toMatchObject(expected);
}

export async function verifyReorderedHoldAndLostRunRetro() {
	const now = Date.UTC(2026, 11, 19, 17, 7, 43);
	const { hub, spoke } = openHubAndSpoke(now, now);
	const heldId = 'opstop0001';
	const lostId = 'lostrun001';
	const fieldsList = [
		{ title: 'Operator held task', kind: 'task', status: 'in_progress' },
		{ status: 'blocked', blocked_reason: 'Never auto-launch' },
		{ status: 'blocked', blocked_reason: 'Run stopped by operator until 2026-12-20T17:07:21.000Z' },
		{
			schedule_never: 1,
			schedule_off: 1,
			schedule_hold_reason: 'Run stopped by operator',
			'note+': 'Confirmed run stop; released code area claims'
		}
	];
	hub.store.applyOps(fieldsList.map((fields) => spoke.appendLocal({ itemId: heldId, fields })));
	expect(await hubRead(hub.items, `?status=all&parent=${heldId}`)).toEqual([]);
	expect(await hubRead(hub.items, `/${heldId}`)).toMatchObject({
		schedule_off: true,
		schedule_hold: { reason: 'Never auto-launch', until: null }
	});
	const fields = { title: 'Unexplained lost task', kind: 'task', status: 'in_progress' };
	const createLost = spoke.appendLocal({ itemId: lostId, fields });
	const stall = trackerStallFields('abandoned', 'managed session disappeared', '654');
	const lostStall = spoke.appendLocal({ itemId: lostId, fields: stall });
	hub.store.applyOps([createLost, lostStall]);
	hub.store.applyOps([lostStall]);
	expect(await hubRead(hub.items, `?status=all&parent=${lostId}`)).toMatchObject([
		{
			title: 'Retro: Unexplained lost task',
			notes: expect.stringContaining('managed session disappeared')
		}
	]);
}

export async function verifyHubReceivesUnconfirmedStopDelivery() {
	let clock = Date.UTC(2026, 11, 19, 17, 4);
	const { hub, spoke, spokeDb } = openHubAndSpoke(clock, clock);
	const spokeItems = new TrackerItemReadRepository(spokeDb, () => clock);
	const api = new TrackerLocalApiService(spoke, spokeItems, {
		now: () => clock,
		runs: new TrackerRunReadRepository(spokeDb, 'dcnuc3')
	});
	const itemId = 'ma3yqx1x16';
	const draft = 'Stop standalone work immediately and wait for primary Mac Ember.';
	spoke.appendLocal({
		itemId,
		fields: { title: 'DetailPanel stop target', kind: 'task', status: 'in_progress' }
	});
	const insert = `INSERT INTO runs(id,item_id,rung,cli,model,state,queued_at,started_at,ended_at,tmux) VALUES (653,?,'sonnet','claude','claude-sonnet-5-5','running',?,?,NULL,?)`;
	spokeDb.prepare(insert).run(itemId, clock, clock, `auto-${itemId}-r653`);
	const response = await api.handle(
		new Request('http://127.0.0.1:7701/messages', {
			method: 'POST',
			headers: { 'x-tracker-as': 'Daniel via Hub' },
			body: JSON.stringify({
				id: '1a2b3c4d-0000-4000-8000-000000000001',
				target: { item: itemId, node: 'dcnuc3', run: 653 },
				text: draft
			})
		})
	);
	const { id: messageId } = (await response.json()) as { id: string };
	const signal = new AbortController().signal;
	const driver: TrackerWatchdogPort = {
		scan: async () => [],
		nudge: async () => false,
		send: async () => false,
		deliver: vi.fn(async () => 'unsubmitted' as const)
	};
	const poll = trackerHubMessageDelivery({ store: spoke, driver, now: () => clock });
	for (const step of [0, 120_000, 20_000]) {
		clock += step;
		await poll(signal);
	}
	expect(hubSessionMessages(spokeItems.getStored(itemId).notes_log)).toMatchObject([
		{ id: messageId, status: 'refused', reason: expect.stringMatching(/not confirmed stopped/i) }
	]);
	const advance = (ms: number) => (clock += ms);
	await verifyHubAlertAndCosDelivery(hub, spoke, {
		itemId,
		messageId,
		draft,
		now: () => clock,
		advance,
		signal
	});
}

async function verifyHubAlertAndCosDelivery(
	hub: ReturnType<typeof stallRetroRuntime>,
	spoke: TrackerPersistenceService,
	input: {
		itemId: string;
		messageId: string;
		draft: string;
		now: () => number;
		advance: (ms: number) => void;
		signal: AbortSignal;
	}
) {
	hub.store.applyOps(spoke.opsSince(0, 100));
	expect(await hubRead(hub.items, `?status=all&parent=${input.itemId}`)).toEqual([]);
	const hubAlerts = Object.values(readWatchdogAlerts(hub.store));
	expect(hubAlerts).toContainEqual(
		expect.objectContaining({
			item_id: input.itemId,
			kind: 'pane-delivery',
			host: 'dcnuc3',
			session: `auto-${input.itemId}-r653`,
			identity: input.messageId,
			reason: expect.stringMatching(/not confirmed stopped.*composer.*tracker stop/i)
		})
	);
	expect(JSON.stringify(hubAlerts)).not.toContain(input.draft);
	const sent: TrackerWatchdogAlert[][] = [];
	const cosDriver: TrackerWatchdogPort = {
		scan: async () => null,
		nudge: async () => false,
		peers: async () => Object.values(readWatchdogAlerts(spoke)),
		send: async (batch) => (sent.push([...batch]), true)
	};
	const round = trackerCosRound(hub.store, cosDriver, {
		now: input.now,
		local: () => Object.values(readWatchdogAlerts(hub.store))
	});
	await round.run(input.signal, false);
	input.advance(120_000);
	await round.run(input.signal, false);
	expect(sent).toEqual([
		[
			expect.objectContaining({
				item_id: input.itemId,
				kind: 'pane-delivery',
				host: 'dcnuc3',
				identity: input.messageId
			})
		]
	]);
}

function openHubAndSpoke(hubNow: number, spokeNow: number) {
	const hubDb = new DatabaseSync(':memory:');
	const spokeDb = new DatabaseSync(':memory:');
	onTestFinished(() => (hubDb.close(), spokeDb.close()));
	const hub = stallRetroRuntime(hubDb, () => hubNow);
	const spoke = new TrackerPersistenceService(spokeDb, 'dcnuc3', { now: () => spokeNow });
	ensureTrackerRunSchema(spokeDb);
	return { hub, spoke, spokeDb };
}

async function hubRead(items: ReturnType<typeof stallRetroRuntime>['items'], path: string) {
	return (await items.handle(new Request(`http://tracker.fixture/items${path}`))).json();
}
