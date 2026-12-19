import { expect, test, vi } from 'vitest';
import type {
	ModelChatError,
	ModelChatSessionAdapter,
	ModelChatStatus
} from '../../../src/adapters/agents-providers/AgyChatSessionAdapter.types';
import {
	cosReceiptReference,
	sendWatchdogAlerts
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import {
	cosDeliveryFixture,
	recordedDependencyQueue
} from '../../support/trackerCosDeliveryFixture';
import {
	chief,
	clock,
	fixtureItem,
	minute,
	notificationFixture,
	owner,
	start
} from './tracker-notification/fixture';

/** Hub messages for Chief of Staff use the digest's destination, keyed by the message id. */
const message = { id: 'abcdefghij-1a2b3c4d', itemId: 'abcdefghij', text: 'Message from Daniel' };

function fakeChatAdapter(
	onTurn: (text: string) => Promise<string>,
	initialStatus: ModelChatStatus = 'idle'
): ModelChatSessionAdapter & { setStatus(next: ModelChatStatus): void } {
	let status: ModelChatStatus = initialStatus;
	return {
		get status() {
			return status;
		},
		conversationId: 'conv-fixture',
		setStatus(next) {
			status = next;
		},
		sendTurn: onTurn,
		onDelta: () => () => {},
		stop() {
			status = 'stopped';
		}
	};
}

test('the hub sends a Chief of Staff message to the digest destination with a stable idempotency id', async () => {
	const f = notificationFixture();
	const channel = f.service.chiefChannel();
	expect(channel).toBeDefined();
	const sent = await channel!.send(message);
	expect(sent).toEqual({ attempt: `hub_message|${message.id}`, result: { status: 'sent' } });
	expect(f.calls).toHaveLength(1);
	const [request] = f.calls;
	expect(request).toMatchObject({
		id: `hub_message|${message.id}`,
		destination: chief,
		headers: { 'x-tracker-event': 'hub_message' }
	});
	expect(JSON.parse(request.body)).toMatchObject({
		event: 'hub_message',
		to: 'chief_of_staff',
		message_id: message.id,
		item_id: message.itemId,
		text: message.text,
		node: 'fixture-node'
	});
});

test('the Chief of Staff callback is used when the hub has no digest destination', async () => {
	const f = notificationFixture({ options: { webhook: undefined, chiefOfStaff: owner } });
	await f.service.chiefChannel()!.send(message);
	expect(f.calls.map((call) => call.destination)).toEqual([owner]);
});

test('a spoke, or a hub whose destinations are unavailable, has no Chief of Staff channel', () => {
	expect(
		notificationFixture({ options: { role: 'spoke' } }).service.chiefChannel()
	).toBeUndefined();
	const unavailable = notificationFixture();
	unavailable.options.destinations.available = () => false;
	expect(unavailable.restart().chiefChannel()).toBeUndefined();
	expect(
		notificationFixture({ options: { webhook: undefined } }).service.chiefChannel()
	).toBeUndefined();
});

function seedFlaggedItem(f: ReturnType<typeof notificationFixture>) {
	f.rows.set(
		'flag1',
		fixtureItem('flag1', {
			title: 'Approve fixture',
			needs_daniel: 1,
			question: 'Ship it?',
			clocks: { needs_daniel: clock(start) }
		})
	);
	f.ops.push({
		seq: 1,
		item_id: 'flag1',
		hlc: clock(start),
		node: 'fixture-node',
		actor: 'Chief of Staff',
		fields: { needs_daniel: 1, question: 'Ship it?' }
	});
	f.at(start + 35 * minute);
}

test('chiefSession serializes Hub messages, watchdog alerts, and digests in order through one queue', async () => {
	const events: string[] = [];
	let releaseFirst!: () => void;
	const firstTurn = new Promise<void>((resolve) => {
		releaseFirst = resolve;
	});
	const adapter = fakeChatAdapter(async (text) => {
		events.push(`start:${text.slice(0, 18)}`);
		if (events.length === 1) await firstTurn;
		events.push(`end:${text.slice(0, 18)}`);
		return `Reply to ${text.slice(0, 12)}`;
	});
	const f = notificationFixture({ options: { chiefSession: () => adapter } });
	seedFlaggedItem(f);

	const channel = f.service.chiefChannel()!;
	const hubPromise = channel.send(message);
	const alertPromise = channel.sendAlert!({
		id: 'ref-1',
		text: 'Watchdog alert: check item flag1'
	});
	const digestPromise = f.service.tick(['flag1']);
	releaseFirst();

	const [hubResult, alertResult] = await Promise.all([hubPromise, alertPromise, digestPromise]);
	expect(hubResult).toEqual({
		attempt: `hub_message|${message.id}`,
		result: { status: 'sent', reply: 'Reply to Message from' }
	});
	expect(alertResult).toEqual({
		attempt: 'watchdog_alert|ref-1',
		result: { status: 'sent', reply: 'Reply to Watchdog ale' }
	});
	expect(f.calls).toHaveLength(0);
	expect(events.slice(0, 4)).toEqual([
		'start:Message from Danie',
		'end:Message from Danie',
		'start:Watchdog alert: ch',
		'end:Watchdog alert: ch'
	]);
	expect(events.length).toBeGreaterThanOrEqual(6);
	expect(events[4]).toMatch(/^start:/);
	expect(events[5]).toMatch(/^end:/);
});

test('chiefSession reports busy for active, stopped, or unavailable sessions and rejects protocol errors', async () => {
	let current: ReturnType<typeof fakeChatAdapter> | undefined;
	const f = notificationFixture({
		options: { webhook: undefined, chiefSession: () => current }
	});
	const channel = f.service.chiefChannel()!;

	expect(await channel.send(message)).toMatchObject({
		result: { status: 'rejected', busy: true }
	});

	current = fakeChatAdapter(async () => 'ok', 'responding');
	expect(await channel.send(message)).toMatchObject({
		result: { status: 'rejected', busy: true }
	});

	current.setStatus('stopped');
	expect(await channel.send(message)).toMatchObject({
		result: { status: 'rejected', busy: true }
	});

	const protocolError = Object.assign(new Error('bad frame'), {
		code: 'protocol'
	}) as ModelChatError;
	current = fakeChatAdapter(async () => {
		throw protocolError;
	});
	expect(await channel.send(message)).toEqual({
		attempt: `hub_message|${message.id}`,
		result: { status: 'rejected', error: 'bad frame' }
	});
});

test('watchdog alerts route through chiefChannel.sendAlert with busy retry and receipt recording', () =>
	cosDeliveryFixture(async ({ store }) => {
		const queue = recordedDependencyQueue().slice(0, 1);
		const received: { id: string; text: string }[] = [];
		let busy = true;
		const chiefChannel = () => ({
			send: vi.fn(async () => ({ attempt: 'hub_message|x', result: { status: 'sent' as const } })),
			sendAlert: vi.fn(async (alert: { id: string; text: string }) => {
				received.push(alert);
				if (busy)
					return {
						attempt: `watchdog_alert|${alert.id}`,
						result: {
							status: 'rejected' as const,
							error: 'Chief of Staff session is busy',
							busy: true
						}
					};
				return { attempt: `watchdog_alert|${alert.id}`, result: { status: 'sent' as const } };
			})
		});
		const driver = trackerWatchdogPort({ transcriptRoots: [] }, 'daniel-primary-mbp', chiefChannel);
		const signal = new AbortController().signal;
		await sendWatchdogAlerts(store, driver, queue, signal);
		expect(received).toHaveLength(1);
		expect(JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]')).toEqual([]);
		busy = false;
		await sendWatchdogAlerts(store, driver, queue, signal);
		expect(received).toHaveLength(2);
		expect(received[1].id).toBe(cosReceiptReference(queue[0]));
		expect(received[1].text).toContain('Tracker watchdog alerts for Chief of Staff.');
		expect(JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]')).toEqual([queue[0].id]);
	}));
