import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import {
	buildOptionAnswer,
	buildOtherAnswer,
	hubNeedsAnswerAdapter,
	needsAnswerPath
} from '../../src/routes/api/hub-home/needsAnswerClient';
import { submitNeedsOptionAnswer, submitNeedsOtherAnswer } from '../../src/built/runtime/needsLiveSubmit';
import type { HomeDeps } from '../../src/routes/api/hub-home/homePolicy.types';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { snapshot } from '../support/trackerOverviewFixture';

const MIGRATION_0005 = readFileSync(
	join(import.meta.dirname, '../../db/migrations/0005-hub-home-chat.sql'),
	'utf8'
);
const NOW = Date.UTC(2026, 11, 14, 3, 30);
const OWNER_ID = 'acct-owner-local';
const FOREIGN_ID = 'acct-foreign-local';

function createLocalD1(): { db: D1Database; raw: DatabaseSync } {
	const raw = new DatabaseSync(':memory:');
	raw.exec(MIGRATION_0005);
	const prepare = (sql: string) => {
		let bound: unknown[] = [];
		const stmt = {
			bind(...args: unknown[]) {
				bound = args;
				return stmt;
			},
			async run() {
				raw.prepare(sql).run(...(bound as never[]));
				return { success: true };
			},
			async first<T>() {
				return (raw.prepare(sql).get(...(bound as never[])) as T | undefined) ?? null;
			},
			async all<T>() {
				return { results: raw.prepare(sql).all(...(bound as never[])) as T[] };
			}
		};
		return stmt;
	};
	return { db: { prepare } as unknown as D1Database, raw };
}

function createMemoryBucket(): OverviewBucket {
	const map = new Map<string, string>();
	return {
		async put(key: string, value: string) {
			map.set(key, value);
		},
		async get(key: string) {
			const v = map.get(key);
			return v === undefined ? null : { async text() { return v; } };
		}
	} as unknown as OverviewBucket;
}

function makeAsk(overrides: Record<string, unknown> = {}) {
	return {
		itemId: 'item-synth-1',
		agentId: 'agent-synth-1',
		agentName: 'Synthetic agent',
		title: 'Release synthetic build',
		question: 'Ship the synthetic release to staging?',
		since: new Date(NOW).toISOString(),
		options: [
			{ label: 'Ship now', effect: 'Publishes staging build.', recommended: true },
			{ label: 'Hold', effect: 'Waits for review.' }
		],
		...overrides
	};
}

function makeSnapshot(openAsks: Array<Record<string, unknown>>) {
	return {
		overview: snapshot(),
		agents: [],
		openAsks,
		plans: [],
		scheduled: [],
		providers: { routines: [], quota: [] }
	};
}

function createLocalHarness() {
	const { db, raw } = createLocalD1();
	const bucket = createMemoryBucket();
	const handovers: Array<Record<string, unknown>> = [];
	const depsFor = (actor: { id: string; kind: 'browser' | 'native' } | null): HomeDeps => ({
		ownerId: OWNER_ID,
		db,
		bucket,
		now: NOW,
		sessions: {
			async resolve() {
				if (!actor) return null;
				return {
					actor: { id: actor.id, name: 'Sam Example' },
					kind: actor.kind,
					resource: actor.kind === 'native' ? 'projects' : 'browser'
				};
			}
		} as unknown as HomeDeps['sessions']
	});

	const browserPost = (body: unknown, actorId: string | null = OWNER_ID) =>
		serveHubHome(
			new Request(`https://hub.local${needsAnswerPath}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			}),
			depsFor(actorId ? { id: actorId, kind: 'browser' } : null)
		);

	const trackerPublishAndClaim = async (openAsks: Array<Record<string, unknown>>) => {
		const res = await serveHubHome(
			new Request('https://hub.local/api/hub-home', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(makeSnapshot(openAsks))
			}),
			depsFor({ id: OWNER_ID, kind: 'native' })
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as { messages: Array<Record<string, unknown>> };
		for (const msg of data.messages) {
			handovers.push(msg);
			await serveHubHome(
				new Request(`https://hub.local${needsAnswerPath}`, {
					method: 'PUT',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ id: msg.id, status: 'sent' })
				}),
				depsFor({ id: OWNER_ID, kind: 'native' })
			);
		}
		return data.messages;
	};

	const rowCount = () => (raw.prepare('SELECT count(*) AS n FROM hub_home_chat').get() as { n: number }).n;

	return { browserPost, trackerPublishAndClaim, handovers, rowCount, close: () => raw.close() };
}

describe('local live answer path (throwaway SQLite D1 + fake tracker, sample mode untouched)', () => {
	let cleanup: (() => void) | null = null;
	afterEach(() => {
		cleanup?.();
		cleanup = null;
	});

	test('happy path: open question -> pick option -> submit -> stored once and handed over once', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		const payload = buildOptionAnswer(ask as never, { option: 1 }, { newId: () => '11111111-1111-4111-8111-111111111111' });
		const res = await h.browserPost(payload);
		expect(res.status).toBe(202);
		expect(h.rowCount()).toBe(1);

		const claimed1 = await h.trackerPublishAndClaim([]);
		const claimed2 = await h.trackerPublishAndClaim([]);
		expect(claimed1).toHaveLength(1);
		expect(claimed2).toHaveLength(0);
		expect(h.handovers).toHaveLength(1);
		expect(h.handovers[0]).toMatchObject({ itemId: 'item-synth-1', option: 1, text: 'Ship now' });
	});

	test('double click with same answer id deduplicates to 1 row & 1 handover; two tabs with distinct ids currently duplicate (gap)', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		// Same id (double click / retry) -> deduplicated by PRIMARY KEY (actor_id, id)
		const sameId = '22222222-2222-4222-8222-222222222222';
		const p1 = buildOptionAnswer(ask as never, { option: 1 }, { newId: () => sameId });
		const [r1, r2] = await Promise.all([h.browserPost(p1), h.browserPost(p1)]);
		expect(r1.status).toBe(202);
		expect(r2.status).toBe(202);
		expect(h.rowCount()).toBe(1);

		// Two tabs sending distinct UUIDs for the same ask before next snapshot push -> currently NOT deduplicated by itemId
		const tabB = buildOptionAnswer(ask as never, { option: 2 }, { newId: () => '33333333-3333-4333-8333-333333333333' });
		const rTabB = await h.browserPost(tabB);
		expect(rTabB.status).toBe(202);
		expect(h.rowCount()).toBe(2);
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(2);
	});

	test('confirm=deploy|money|secret refuses unconfirmed option on client and server, accepts confirmed:true', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		for (const confirm of ['deploy', 'money', 'secret'] as const) {
			const ask = makeAsk({ itemId: `item-${confirm}`, confirm });
			await h.trackerPublishAndClaim([ask]);

			// Client refuses without confirmed:true
			expect(() => buildOptionAnswer(ask as never, { option: 1 })).toThrow(/needs the confirm step first/);

			// Server ALSO refuses hand-crafted unconfirmed payload
			const unconfirmed = {
				id: crypto.randomUUID(),
				agentId: ask.agentId,
				itemId: ask.itemId,
				kind: 'answer',
				question: ask.question,
				text: 'Ship now',
				option: 1
			};
			const badRes = await h.browserPost(unconfirmed);
			expect(await badRes.json()).toMatchObject({ status: 'refused' });

			// Confirmed succeeds
			const okPayload = buildOptionAnswer(ask as never, { option: 1, confirmed: true });
			const okRes = await h.browserPost(okPayload);
			expect(okRes.status).toBe(202);
		}
		expect(h.rowCount()).toBe(3);
	});

	test('already answered (after snapshot update) and closed meanwhile are refused with 0 rows and 0 handovers', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		// Question closed meanwhile (tracker removes ask from openAsks before user submits)
		await h.trackerPublishAndClaim([]);
		const late = buildOptionAnswer(ask as never, { option: 1 });
		const res = await h.browserPost(late);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id: late.id, status: 'refused' });
		expect(h.rowCount()).toBe(0);
		expect(h.handovers).toHaveLength(0);
	});

	test('network failure preserves choice and retry with same id sends once via hubNeedsAnswerAdapter', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		let attempts = 0;
		const flakyApi = {
			async send(_method: string, _path: string, body: unknown) {
				attempts += 1;
				if (attempts === 1) throw new Error('network offline');
				const res = await h.browserPost(body);
				return res.json();
			},
			async get() { return {}; }
		};
		const adapter = hubNeedsAnswerAdapter(flakyApi as never);
		const step = async (input: Record<string, unknown>) => ({
			answerRequest: {
				method: 'POST',
				path: needsAnswerPath,
				body: buildOptionAnswer(input.ask as never, { option: input.option as number }, { newId: () => String(input.answerId) })
			}
		});
		const stableId = '44444444-4444-4444-8444-444444444444';
		const deps = {
			steps: { 'NeedsYouAnswerFactory::submit-answer': step },
			adapter,
			newId: () => stableId
		};

		await expect(submitNeedsOptionAnswer(deps, ask as never, { option: 1 })).rejects.toThrow(/failed/);
		expect(h.rowCount()).toBe(0);

		const receipt = await submitNeedsOptionAnswer(deps, ask as never, { option: 1 });
		expect(receipt).toMatchObject({ id: stableId, status: 'queued' });
		expect(h.rowCount()).toBe(1);
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(1);
	});

	test('signed-out, foreign account, and over-long text (>2000 chars) are refused with 0 rows and 0 handovers', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		const valid = buildOptionAnswer(ask as never, { option: 1 });
		expect((await h.browserPost(valid, null)).status).toBe(404);
		expect((await h.browserPost(valid, FOREIGN_ID)).status).toBe(404);

		const tooLong = 'x'.repeat(2001);
		expect(() => buildOtherAnswer(ask as never, tooLong)).toThrow(/too long/);
		await expect(
			submitNeedsOtherAnswer({ steps: {}, adapter: { request: async () => ({}) } }, ask as never, tooLong)
		).rejects.toThrow(/too long/);
		const serverTooLong = await h.browserPost({
			id: crypto.randomUUID(),
			agentId: ask.agentId,
			itemId: ask.itemId,
			kind: 'answer',
			question: ask.question,
			text: tooLong
		});
		expect(serverTooLong.status).toBe(400);
		expect(h.rowCount()).toBe(0);
		expect(h.handovers).toHaveLength(0);
	});
});
