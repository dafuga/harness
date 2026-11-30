import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNotificationService } from '../../src/services/projects-sessions/TrackerNotificationService';
import type {
	TrackerDeliveryRequest,
	TrackerNotificationOptions,
	TrackerNotificationState
} from '../../src/services/projects-sessions/TrackerNotificationService.types';

const unitId = 'service.projects-sessions-tracker-notification';
const now = Date.parse('2026-02-02T20:00:00Z');
const cos = { kind: 'http' as const, id: 'cos' };

function make(over: Partial<TrackerNotificationOptions> = {}) {
	const state = {
		outbox: new Map(),
		flags: new Map(),
		cursor: null
	} as unknown as TrackerNotificationState;
	const destinations = {
		available: vi.fn((d: { id: string }) => d.id === 'cos'),
		send: vi.fn(async (_request: TrackerDeliveryRequest) => ({ status: 'sent' as const }))
	};
	const options = {
		role: 'hub',
		now: () => now,
		source: { node: 'fixture-node', tz: 'Europe/Lisbon', createdAt: 0, items: () => [] },
		destinations,
		queue: {
			update: (change: (draft: TrackerNotificationState) => unknown) => change(state),
			exclusive: (work: () => unknown) => work()
		},
		chiefOfStaff: cos,
		...over
	} as unknown as TrackerNotificationOptions;
	return { options, state, destinations };
}

function svc(over: Partial<TrackerNotificationOptions> = {}) {
	return new TrackerNotificationService(make(over).options);
}

function record(state: string, method: string, cases: unknown[]) {
	const symbol = `TrackerNotificationService.${method}`;
	const meta = { unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` };
	recordExampleCases(meta, cases as never);
}

function expectDisabled(status: unknown, chiefOfStaff: string, note: string) {
	expect(status).toEqual({ chiefOfStaff, webhook: { sender: false, note } });
}

test('status-reports-disabled-sender-for-spoke-and-hub-without-webhook', () => {
	const hub = svc().status();
	const spoke = svc({ role: 'spoke' }).status();
	const otherStatus = svc({ chiefOfStaff: { kind: 'http', id: 'other' } }).status();
	expectDisabled(hub, 'configured', 'webhook sender is disabled');
	expectDisabled(spoke, 'configured', 'only the hub sends webhook events');
	expectDisabled(otherStatus, 'not configured', 'webhook sender is disabled');
	record('status-reports-disabled-sender-for-spoke-and-hub-without-webhook', 'status', [
		{ name: 'hub without webhook', input: { role: 'hub' }, output: hub },
		{ name: 'spoke role', input: { role: 'spoke' }, output: spoke },
		{ name: 'chief of staff not available', input: { chief: 'other' }, output: otherStatus }
	]);
});

test('status-counts-outbox-and-flags-for-hub-webhook', () => {
	const { options, state } = make({
		webhook: {
			destination: cos,
			routes: { ana: { destination: { kind: 'http', id: 'ana' } } },
			reminderTimes: ['09:00']
		}
	});
	const rows = [
		{ key: 'sent|1', status: 'sent', attempts: 1, createdAt: now, sentAt: 1770000000000 },
		{ key: 'stuck|1', status: 'pending', attempts: 3, createdAt: now - 7_200_000 },
		{ key: 'fresh|1', status: 'pending', attempts: 0, createdAt: now }
	];
	for (const r of rows)
		state.outbox.set(r.key, {
			kind: 'done',
			itemId: null,
			payload: {},
			nextAt: now,
			...r
		} as never);
	state.flags.set('a', { status: 'active' } as never);
	state.flags.set('b', { status: 'closed' } as never);
	const status = new TrackerNotificationService(options).status();
	expect(status).toEqual({
		chiefOfStaff: 'configured',
		webhook: {
			sender: true,
			configured: true,
			outbox: { sent: 1, pending: 2 },
			active_escalations: 1,
			paused: false,
			last_sent_at: new Date(1770000000000).toISOString(),
			stuck: 1,
			routes: [{ name: 'ana', ready: false }],
			reminder_times: ['09:00']
		}
	});
	record('status-counts-outbox-and-flags-for-hub-webhook', 'status', [
		{
			name: 'outbox, stuck rows, routes and pause state',
			input: { rows: 3, flags: 2 },
			output: status
		}
	]);
});

test('chief-channel-sends-one-hub-message', async () => {
	const { options, destinations } = make();
	const channel = new TrackerNotificationService(options).chiefChannel();
	const out = await channel!.send({ id: 'm1', itemId: 'item123456', text: 'Hello' });
	expect(destinations.send).toHaveBeenCalledTimes(1);
	const request = destinations.send.mock.calls[0]?.[0];
	expect(request.id).toBe('hub_message|m1');
	expect(request.destination).toEqual(cos);
	expect(request.headers).toEqual({
		'content-type': 'application/json',
		'user-agent': 'tracker',
		'x-tracker-event': 'hub_message',
		'x-tracker-event-id': 'hub_message|m1'
	});
	expect(JSON.parse(request.body)).toEqual({
		event_id: 'hub_message|m1',
		event: 'hub_message',
		to: 'chief_of_staff',
		message_id: 'm1',
		item_id: 'item123456',
		text: 'Hello',
		node: 'fixture-node',
		sent_at: '2026-02-02T20:00:00.000Z'
	});
	expect(out).toEqual({ attempt: 'hub_message|m1', result: { status: 'sent' } });
	record('chief-channel-sends-one-hub-message', 'chiefChannel', [
		{ name: 'hub message reaches chief of staff', input: { id: 'm1' }, output: out }
	]);
});

test('chief-channel-undefined-for-spoke-or-unavailable-destination', async () => {
	const spoke = svc({ role: 'spoke' }).chiefChannel();
	const other = svc({ chiefOfStaff: { kind: 'http', id: 'other' } }).chiefChannel();
	const none = svc({ chiefOfStaff: undefined }).chiefChannel();
	expect([spoke, other, none]).toEqual([undefined, undefined, undefined]);
	const routed = make({ chiefOfStaff: { kind: 'http', id: 'zzz' }, webhook: { destination: cos } });
	await new TrackerNotificationService(routed.options).chiefChannel()!.send({
		id: 'm2',
		itemId: 'item1',
		text: 'Hi'
	});
	const [[sent]] = routed.destinations.send.mock.calls;
	const sentTo = sent?.destination.id;
	expect(sentTo).toBe('cos');
	record('chief-channel-undefined-for-spoke-or-unavailable-destination', 'chiefChannel', [
		{ name: 'spoke has no channel', input: { role: 'spoke' }, output: null },
		{ name: 'unavailable destination has no channel', input: { chief: 'other' }, output: null },
		{ name: 'no chief configured', input: { chief: null }, output: null },
		{
			name: 'webhook destination used when chief is zzz',
			input: { chief: 'zzz' },
			output: { destination: sentTo }
		}
	]);
});

test('pause-records-first-pauser-only-on-hub-webhook', async () => {
	const hub = make({ webhook: { destination: cos } });
	await new TrackerNotificationService(hub.options).pause('daniel');
	const first = hub.state.paused;
	await new TrackerNotificationService(hub.options).pause('other');
	expect(hub.state.paused).toEqual({ at: now, by: 'daniel' });
	const blank = make({ webhook: { destination: cos } });
	await new TrackerNotificationService(blank.options).pause('');
	expect(blank.state.paused).toEqual({ at: now, by: null });
	const spoke = make({ role: 'spoke', webhook: { destination: cos } });
	await new TrackerNotificationService(spoke.options).pause('daniel');
	const noHook = make();
	await new TrackerNotificationService(noHook.options).pause('daniel');
	expect(spoke.state.paused).toBeUndefined();
	expect(noHook.state.paused).toBeUndefined();
	record('pause-records-first-pauser-only-on-hub-webhook', 'pause', [
		{ name: 'first pauser kept', input: { by: 'daniel' }, output: first },
		{ name: 'blank pauser recorded as null', input: { by: '' }, output: blank.state.paused },
		{ name: 'spoke does nothing', input: { role: 'spoke' }, output: spoke.state.paused ?? null }
	]);
});

test('enqueue-autolaunch-adds-one-pending-outbox-row', () => {
	const hub = make({ webhook: { destination: cos } });
	const entry = { kind: 'autolaunch' as const, key: 'auto|1', payload: { title: 'Auto-launch' } };
	const service = new TrackerNotificationService(hub.options);
	service.enqueue(entry);
	service.enqueue(entry);
	expect(hub.state.outbox.size).toBe(1);
	const row = hub.state.outbox.get('auto|1');
	expect(row).toMatchObject({ key: 'auto|1', kind: 'autolaunch', itemId: null, status: 'pending' });
	expect(row).toMatchObject({ attempts: 0, createdAt: now, nextAt: now });
	expect(row?.payload).toMatchObject({
		event: 'autolaunch',
		item_id: null,
		needs_daniel: false,
		escalation: 0,
		node: 'fixture-node',
		occurred_at: '2026-02-02T20:00:00.000Z',
		title: 'Auto-launch'
	});
	const spoke = make({ role: 'spoke', webhook: { destination: cos } });
	new TrackerNotificationService(spoke.options).enqueue(entry);
	expect(spoke.state.outbox.size).toBe(0);
	record('enqueue-autolaunch-adds-one-pending-outbox-row', 'enqueue', [
		{ name: 'duplicate autolaunch stored once', input: entry, output: { outboxSize: 1 } },
		{ name: 'spoke ignores autolaunch', input: { role: 'spoke' }, output: { outboxSize: 0 } }
	]);
});
