import { info } from 'node:console';
import { env } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import type { TrackerJobFence } from '../../src/lib/projects-sessions/reviews-drafts/jobFence.types';
import type {
	OutgoingDraftSendResult,
	OutgoingDraftSink,
	OutgoingDraftSinkPayload
} from '../../src/lib/projects-sessions/reviews-drafts/outgoingDraft.types';
import { OutgoingDraftJob } from '../../src/lib/projects-sessions/reviews-drafts/OutgoingDraftJob';
import { TrackerHubSqlStore } from '../../src/lib/projects-sessions/store/TrackerHubSqlStore';
import { createSqliteDoStorage, createSqlJobFence } from './b4JobFenceFixture';
import type {
	B4FixtureOptions,
	CapturedSinkDelivery,
	MockSinkOutcome
} from './b4ReviewsDraftsFixture.types';

export type { B4FixtureOptions, CapturedSinkDelivery, MockSinkOutcome };

export const SAMPLE_DRAFT_MESSAGE = {
	channel: 'gmail' as const,
	account: 'synthetic-acct@example.test',
	to: ['recipient@example.test'],
	cc: [],
	subject: 'Synthetic draft subject',
	body: 'Exact approved synthetic body\nLine 2.'
};

/** Mock-mode fixture for B4 reviewed asks and outgoing drafts. Refuses production execution. */
export function b4ReviewsDraftsFixture(options: B4FixtureOptions) {
	if (options.mock !== true || env.NODE_ENV !== 'test' || env.VITEST !== 'true') {
		throw new Error('Tracker B4 MOCK requires Vitest in test mode');
	}
	let currentMs = options.startAt ?? Date.parse('2026-01-15T21:55:00Z');
	const now = () => currentMs;
	const logs: string[] = [];
	const log = (message: string) => {
		const line = `[MOCK] Tracker B4 ${message}`;
		logs.push(line);
		info(line);
	};
	log('initialized offline SQLite fixture');

	const db = new DatabaseSync(':memory:');
	const storage = createSqliteDoStorage(db);
	const fence = createSqlJobFence(
		storage.sql,
		now,
		options.initialOwners ?? { reviews: 'worker', drafts: 'worker' }
	);
	const sinkState = createMockSink(log);
	let runtime = buildFixtureRuntime(storage, fence, sinkState.sink, now);

	return {
		get store() {
			return runtime.store;
		},
		get drafts() {
			return runtime.drafts;
		},
		sql: storage.sql,
		fence,
		sink: sinkState.sink,
		logs,
		deliveries: sinkState.deliveries,
		now,
		setTime: (ms: number) => (currentMs = ms),
		advance: (ms: number) => (currentMs += ms),
		setSinkOutcome: sinkState.setOutcome,
		setSinkAvailable: sinkState.setAvailable,
		seedItem: (itemId: string, fields: Record<string, unknown>, seq = 1) =>
			seedHubItem(runtime.store, currentMs, { itemId, fields, seq }),
		restart: () => {
			log('simulated Durable Object restart');
			runtime = buildFixtureRuntime(storage, fence, sinkState.sink, now);
		},
		close: () => db.close()
	};
}

function buildFixtureRuntime(
	storage: DurableObjectStorage,
	fence: TrackerJobFence,
	sink: OutgoingDraftSink,
	now: () => number
) {
	const store = new TrackerHubSqlStore(storage, {
		node: 'cloudflare-hub-mock',
		dbId: 'b4-mock-db',
		now
	});
	const drafts = new OutgoingDraftJob({
		sql: storage.sql,
		store,
		fence,
		sink,
		now,
		holder: 'worker-drafts-1',
		owner: 'worker'
	});
	return { store, drafts };
}

function seedHubItem(
	store: TrackerHubSqlStore,
	now: number,
	input: { itemId: string; fields: Record<string, unknown>; seq: number }
) {
	store.applyOps([
		{
			op_id: `seed-${input.itemId}-${input.seq}`,
			item_id: input.itemId,
			fields: input.fields,
			hlc: `${String(now).padStart(15, '0')}-${String(input.seq).padStart(4, '0')}-seed`,
			node: 'seed-spoke'
		}
	]);
}

function createMockSink(log: (message: string) => void) {
	const deliveries: CapturedSinkDelivery[] = [];
	let outcome: MockSinkOutcome = 'online';
	let available = true;
	const sink: OutgoingDraftSink = {
		canSend: () => available,
		async send(payload: OutgoingDraftSinkPayload): Promise<OutgoingDraftSendResult> {
			log(`draft-sink ${payload.draftId}@r${payload.revision} ${outcome}`);
			if (outcome === 'outage') return { kind: 'failed' };
			const bytes = new Uint8Array(payload.bytes);
			deliveries.push({
				draftId: payload.draftId,
				revision: payload.revision,
				attempt: payload.attempt,
				bytes,
				text: new TextDecoder().decode(bytes),
				sha256: payload.sha256
			});
			if (outcome === 'lost-ack') throw new Error('MOCK sink acknowledgement timeout');
			return { kind: 'sent', receipt: { reference: `mock-rcpt-${deliveries.length}` } };
		}
	};
	return {
		sink,
		deliveries,
		setOutcome: (next: MockSinkOutcome) => (outcome = next),
		setAvailable: (next: boolean) => (available = next)
	};
}
