import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import {
	buildOptionAnswer,
	buildOtherAnswer,
	clearAnswerId,
	hubNeedsAnswerAdapter,
	needsAnswerPath,
	sendNeedsAnswer,
	stableAnswerId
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

	test('20 parallel submits with distinct ids store exactly 1 row and 1 handover; already-answered before next snapshot is refused; normal chat unchanged', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		// 20 parallel submits with 20 distinct UUIDs (two tabs / rapid double clicks) -> atomically 1 row & 1 handover
		const responses = await Promise.all(
			Array.from({ length: 20 }, (_, i) =>
				h.browserPost(
					buildOptionAnswer(ask as never, { option: (i % 2) + 1 }, { newId: () => crypto.randomUUID() })
				)
			)
		);
		const queuedCount = responses.filter((r) => r.status === 202).length;
		const refusedCount = responses.filter((r) => r.status === 200).length;
		expect(queuedCount).toBe(1);
		expect(refusedCount).toBe(19);
		expect(h.rowCount()).toBe(1);

		// Claim & mark 'sent', keeping the SAME snapshot (ask still in openAsks) -> a later submit with new id is STILL refused
		const claimed = await h.trackerPublishAndClaim([ask]);
		expect(claimed).toHaveLength(1);
		expect(h.handovers).toHaveLength(1);

		const lateDistinct = buildOptionAnswer(ask as never, { option: 2 }, { newId: () => crypto.randomUUID() });
		const lateRes = await h.browserPost(lateDistinct);
		expect(lateRes.status).toBe(200);
		expect(lateRes.headers.get('x-harness-answer-outcome')).toBe('already-answered');
		expect(await lateRes.json()).toEqual({ id: lateDistinct.id, status: 'refused' });
		expect(h.rowCount()).toBe(1);

		// Normal chat messages (kind: 'message' to cos) remain completely unaffected and allow multiple messages
		const m1 = await h.browserPost({ id: crypto.randomUUID(), agentId: 'cos', itemId: 'cos', kind: 'message', question: null, text: 'First chat' });
		const m2 = await h.browserPost({ id: crypto.randomUUID(), agentId: 'cos', itemId: 'cos', kind: 'message', question: null, text: 'Second chat' });
		expect(m1.status).toBe(202);
		expect(m2.status).toBe(202);
		expect(h.rowCount()).toBe(3);
	});

	test('confirm=deploy|money|secret refuses unconfirmed option AND unconfirmed free-text Other on server; accepts confirmed:true', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		for (const confirm of ['deploy', 'money', 'secret'] as const) {
			const askOpt = makeAsk({ itemId: `item-opt-${confirm}`, confirm });
			const askOther = makeAsk({ itemId: `item-other-${confirm}`, confirm });
			await h.trackerPublishAndClaim([askOpt, askOther]);

			// Client refuses unconfirmed option
			expect(() => buildOptionAnswer(askOpt as never, { option: 1 })).toThrow(/needs the confirm step first/);

			// Server refuses unconfirmed option
			const badOpt = await h.browserPost({
				id: crypto.randomUUID(),
				agentId: askOpt.agentId,
				itemId: askOpt.itemId,
				kind: 'answer',
				question: askOpt.question,
				text: 'Ship now',
				option: 1
			});
			expect(await badOpt.json()).toMatchObject({ status: 'refused' });

			// Server refuses unconfirmed free-text ("Other")
			const badOther = await h.browserPost(
				buildOtherAnswer(askOther as never, 'Custom deploy note', { newId: () => crypto.randomUUID() })
			);
			expect(badOther.status).toBe(200);
			expect(await badOther.json()).toMatchObject({ status: 'refused' });

			// Confirmed option AND confirmed free-text both succeed
			const okOpt = await h.browserPost(
				buildOptionAnswer(askOpt as never, { option: 1, confirmed: true }, { newId: () => crypto.randomUUID() })
			);
			const okOther = await h.browserPost(
				buildOtherAnswer(askOther as never, 'Custom deploy note', {
					newId: () => crypto.randomUUID(),
					confirmed: true
				})
			);
			expect(okOpt.status).toBe(202);
			expect(okOther.status).toBe(202);
		}
		expect(h.rowCount()).toBe(6);
	});

	test('stableAnswerId keeps one answerId per open question across retries and page reload after unclear timeout', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const ask = makeAsk();
		await h.trackerPublishAndClaim([ask]);

		// Simulate persistent browser sessionStorage surviving a page reload
		const backing = new Map<string, string>();
		const storage = {
			getItem: (k: string) => backing.get(k) ?? null,
			setItem: (k: string, v: string) => void backing.set(k, v),
			removeItem: (k: string) => void backing.delete(k)
		};

		// First submit reaches server (queued), then client experiences unclear network timeout
		const firstPayload = buildOptionAnswer(ask as never, { option: 1 }, { storage });
		const firstRes = await h.browserPost(firstPayload);
		expect(firstRes.status).toBe(202);

		// Page reloads -> fresh call to buildOptionAnswer/stableAnswerId gets the EXACT same id
		const afterReloadPayload = buildOptionAnswer(ask as never, { option: 1 }, { storage });
		expect(afterReloadPayload.id).toBe(firstPayload.id);
		expect(stableAnswerId(ask, storage)).toBe(firstPayload.id);

		const retryRes = await h.browserPost(afterReloadPayload);
		expect(retryRes.status).toBe(202);
		expect(h.rowCount()).toBe(1);
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(1);

		clearAnswerId(ask, storage);
		expect(stableAnswerId(ask, storage)).not.toBe(firstPayload.id);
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

	test('re-flagged item (new text OR new askedAt/since) allows second answer; changed question while open refused; old client & storage cleanup', async () => {
		const h = createLocalHarness();
		cleanup = h.close;
		const backing = new Map<string, string>();
		const storage = {
			getItem: (k: string) => backing.get(k) ?? null,
			setItem: (k: string, v: string) => void backing.set(k, v),
			removeItem: (k: string) => void backing.delete(k)
		};

		// 1. First flag -> answered via sendNeedsAnswer -> stored id cleared from storage after success
		const ask1 = makeAsk({ since: '2026-12-14T03:30:00.000Z' });
		await h.trackerPublishAndClaim([ask1]);
		const p1 = buildOptionAnswer(ask1 as never, { option: 1 }, { storage });
		expect(backing.size).toBe(1);
		const api = {
			async send(_m: string, _p: string, body: unknown) {
				return (await h.browserPost(body)).json();
			},
			async get() { return {}; }
		};
		const r1 = await sendNeedsAnswer(api as never, p1, { ask: ask1 as never, storage });
		expect(r1).toMatchObject({ id: p1.id, status: 'queued' });
		expect(backing.size).toBe(0);
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(1);

		// 2. Re-flagged with NEW question text while first answer is still 'sent' in retain window -> allowed!
		const ask2 = makeAsk({
			question: 'Second question on the same item?',
			since: '2026-12-14T03:32:00.000Z'
		});
		await h.trackerPublishAndClaim([ask2]);
		// Old page submitting stale question text -> refused with "This question has changed."
		const staleRes = await h.browserPost(buildOptionAnswer(ask1 as never, { option: 1 }, { newId: () => crypto.randomUUID() }));
		expect(staleRes.headers.get('x-harness-answer-outcome')).toBe('question-changed');
		expect(staleRes.headers.get('x-harness-answer-message')).toBe('This question has changed.');
		expect(await staleRes.json()).toMatchObject({ status: 'refused' });
		// Legitimate answer to new question -> succeeds!
		const p2 = buildOptionAnswer(ask2 as never, { option: 2 }, { storage });
		expect(p2.id).not.toBe(p1.id);
		const p2Res = await h.browserPost(p2);
		expect(p2Res.status).toBe(202);
		expect(p2Res.headers.get('x-harness-answer-outcome')).toBe('stored');
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(2);

		// 3. Re-flagged with SAME text as ask1 later with a NEW since (askedAt) -> allowed!
		const ask3 = makeAsk({ since: '2026-12-14T03:35:00.000Z' });
		await h.trackerPublishAndClaim([ask3]);
		// Simulate older client (Mac/iPhone) sending raw HomeChatInput with NO question identity field
		const oldClientPayload = {
			id: crypto.randomUUID(),
			agentId: ask3.agentId,
			itemId: ask3.itemId,
			kind: 'answer',
			question: ask3.question,
			text: 'Ship now',
			option: 1
		};
		const oldRes = await h.browserPost(oldClientPayload);
		expect(oldRes.status).toBe(202);
		expect(oldRes.headers.get('x-harness-answer-outcome')).toBe('stored');
		// Second submit from old client for same ask3 -> refused as already-answered
		const oldClientDup = await h.browserPost({ ...oldClientPayload, id: crypto.randomUUID() });
		expect(oldClientDup.headers.get('x-harness-answer-outcome')).toBe('already-answered');
		expect(await oldClientDup.json()).toMatchObject({ status: 'refused' });
		await h.trackerPublishAndClaim([]);
		expect(h.handovers).toHaveLength(3);

		// 4. Old client sending unconfirmed free text on a confirm=deploy ask -> readable confirm-required refusal
		const askConfirm = makeAsk({ itemId: 'item-old-confirm', confirm: 'deploy', since: '2026-12-14T03:36:00.000Z' });
		await h.trackerPublishAndClaim([askConfirm]);
		const oldConfirmFreeText = await h.browserPost({
			id: crypto.randomUUID(),
			agentId: askConfirm.agentId,
			itemId: askConfirm.itemId,
			kind: 'answer',
			question: askConfirm.question,
			text: 'Deploy anyway'
		});
		expect(oldConfirmFreeText.headers.get('x-harness-answer-outcome')).toBe('confirm-required');
		expect(await oldConfirmFreeText.json()).toMatchObject({ status: 'refused' });
	});
});
