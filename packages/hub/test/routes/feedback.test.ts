import { createHash, createHmac } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import {
	FEEDBACK_MAX_SCREENSHOT_CHARS,
	FEEDBACK_PATH
} from '../../src/routes/api/feedback/feedbackInput';
import { serveFeedback } from '../../src/routes/api/feedback/feedbackPolicy';
import type {
	FeedbackDeps,
	FeedbackSession
} from '../../src/routes/api/feedback/feedbackPolicy.types';
import { homeKey } from '../../src/routes/api/hub-home/homeStore';

// Minimal 1x1 transparent PNG bytes, base64-encoded (synthetic isolated fixture).
const VALID_PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;
const ORIGIN = 'https://hub.example.test';
const NOW = 1795815000000;
const GATEWAY_KEY = 'synthetic-feedback-gateway-key-for-tests';

const ownerSession: FeedbackSession = {
	kind: 'browser',
	resource: 'projects',
	actor: {
		id: 'fixture-owner',
		email: 'owner@example.test',
		name: 'Fixture Owner',
		emailVerified: true
	}
};

function memoryBucket() {
	const objects = new Map<string, { body: string; contentType?: string }>();
	return {
		objects,
		async get(key: string) {
			const hit = objects.get(key);
			return hit ? { text: async () => hit.body } : null;
		},
		async put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }) {
			objects.set(key, { body: value, contentType: options?.httpMetadata?.contentType });
		},
		async delete(keys: string | string[]) {
			for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
		}
	};
}

function memoryDb(changes = 1) {
	const rows: { sql: string; args: unknown[] }[] = [];
	const db = {
		prepare(sql: string) {
			return {
				bind(...args: unknown[]) {
					return {
						async run() {
							rows.push({ sql, args });
							return { meta: { changes } };
						}
					};
				}
			};
		}
	} as unknown as D1Database;
	return { db, rows };
}

function feedbackRequest(
	body: unknown,
	options: { method?: string; contentType?: string; path?: string } = {}
) {
	const hasBody = options.method !== 'GET';
	return new Request(ORIGIN + (options.path ?? FEEDBACK_PATH), {
		method: options.method ?? 'POST',
		...(hasBody && {
			body: typeof body === 'string' ? body : JSON.stringify(body),
			headers: { 'content-type': options.contentType ?? 'application/json' }
		})
	});
}

function fixture(overrides: Partial<FeedbackDeps> = {}) {
	const bucket = memoryBucket();
	const { db, rows } = memoryDb();
	const fetcher = vi.fn<typeof fetch>(async () => Response.json({ id: 'item-1' }, { status: 201 }));
	const resolve = vi.fn(async () => ownerSession as FeedbackSession | null);
	const deps: FeedbackDeps = {
		ownerId: ownerSession.actor.id,
		sessions: { resolve },
		bucket,
		db,
		gateway: { origin: 'https://tracker.example.test', key: GATEWAY_KEY },
		fetcher,
		newId: () => '11111111-2222-4333-8444-555555555555',
		now: NOW,
		...overrides
	};
	return { deps, bucket, rows, fetcher, resolve };
}

test('enforces configuration, method, authentication, and allowed Hub user scope', async () => {
	const valid = { screenshot: VALID_PNG_DATA_URL, note: 'hi', path: '/home' };
	const cases: [number, Request, Partial<FeedbackDeps>, FeedbackSession | null][] = [
		[404, feedbackRequest(valid), { ownerId: undefined, allowedActorIds: undefined }, ownerSession],
		[405, feedbackRequest(null, { method: 'GET' }), {}, ownerSession],
		[401, feedbackRequest(valid), {}, null],
		[
			403,
			feedbackRequest(valid),
			{},
			{ ...ownerSession, actor: { ...ownerSession.actor, id: 'other' } }
		],
		[415, feedbackRequest(valid, { contentType: 'text/plain' }), {}, ownerSession]
	];
	for (const [status, req, overrides, session] of cases) {
		const f = fixture(overrides);
		f.resolve.mockResolvedValueOnce(session);
		expect((await serveFeedback(req, f.deps)).status).toBe(status);
	}
});

test('validates PNG data URL, size, note, and pathname-only route without storing or forwarding', async () => {
	const { deps, bucket, fetcher } = fixture();
	const invalidInputs: unknown[] = [
		{ screenshot: 'data:image/jpeg;base64,/9j/4AAQ', note: 'Bad mime', path: '/home' },
		{ screenshot: 'data:image/png;base64,bm90LWEtcG5n', note: 'Fake png bytes', path: '/home' },
		{
			screenshot: `data:image/png;base64,${VALID_PNG_BASE64}${'A'.repeat(FEEDBACK_MAX_SCREENSHOT_CHARS)}`,
			note: 'Oversized png',
			path: '/home'
		},
		{ screenshot: VALID_PNG_DATA_URL, note: '   ', path: '/home' },
		{
			screenshot: VALID_PNG_DATA_URL,
			note: 'Full URL rejected',
			path: 'https://hub.example.test/home'
		},
		{ screenshot: VALID_PNG_DATA_URL, note: 'Query rejected', path: '/home?secret=1' },
		{ screenshot: VALID_PNG_DATA_URL, note: 'Hash rejected', path: '/home#frag' },
		{ screenshot: VALID_PNG_DATA_URL, note: 'Extra key', path: '/home', extra: true }
	];

	for (const payload of invalidInputs) {
		const response = await serveFeedback(feedbackRequest(payload), deps);
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'invalid-input' });
	}
	expect(bucket.objects.size).toBe(0);
	expect(fetcher).not.toHaveBeenCalled();
});

test('stores private attachment in R2 and creates Chief-of-Staff item via authenticated TrackerHMAC gateway', async () => {
	const { deps, bucket, fetcher } = fixture();
	const response = await serveFeedback(
		feedbackRequest({
			screenshot: VALID_PNG_DATA_URL,
			note: '  Header overlaps badge  ',
			path: '/projects'
		}),
		deps
	);
	expect(response.status).toBe(201);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	expect(response.headers.get('authorization')).toBeNull();

	const body = (await response.json()) as {
		ok: boolean;
		id: string;
		status: string;
		attachment: { id: string; kind: string; title: string; bytes: number };
	};
	expect(body).toMatchObject({
		ok: true,
		id: '11111111-2222-4333-8444-555555555555',
		status: 'created'
	});
	expect(body.attachment.id).toMatch(/^[0-9a-f]{64}$/);
	expect(JSON.stringify(body)).not.toContain(VALID_PNG_DATA_URL);
	expect(JSON.stringify(body)).not.toContain(GATEWAY_KEY);

	const ownerSegment = (await homeKey(ownerSession.actor.id)).split('/').at(-1);
	const stored = bucket.objects.get(`hub-home-docs/v1/${ownerSegment}/${body.attachment.id}`);
	expect(stored?.contentType).toBe('application/json');
	expect(JSON.parse(stored?.body ?? '{}')).toMatchObject({
		images: { 'feedback-screenshot': VALID_PNG_DATA_URL }
	});

	const [targetUrl, init] = fetcher.mock.calls[0]!;
	expect(String(targetUrl)).toBe('https://tracker.example.test/sync/owner/feedback');
	const sentBody = String(init?.body ?? '');
	expect(JSON.parse(sentBody)).toMatchObject({
		id: body.id,
		kind: 'feedback',
		routeTo: 'cos',
		agent: 'Chief of Staff',
		note: 'Header overlaps badge',
		path: '/projects',
		attachment: body.attachment
	});
	const digest = createHash('sha256').update(sentBody).digest('hex');
	const sig = createHmac('sha256', GATEWAY_KEY)
		.update(`POST\n/sync/owner/feedback\n${NOW}\n${digest}`)
		.digest('hex');
	expect((init?.headers as Record<string, string>).authorization).toBe(
		`TrackerHMAC ts=${NOW},sig=${sig}`
	);
});

test('falls back to D1 hub_home_chat queue when gateway is absent and rings account sync', async () => {
	const ring = vi.fn(async () => new Response(null, { status: 204 }));
	const accounts = {
		idFromName: () => 'acct-id' as unknown as DurableObjectId,
		get: () => ({ fetch: ring }) as unknown as DurableObjectStub
	} as unknown as DurableObjectNamespace;
	const { deps, rows, bucket } = fixture({ gateway: undefined, accounts });

	const response = await serveFeedback(
		feedbackRequest({
			screenshot: VALID_PNG_DATA_URL,
			note: 'Queue feedback',
			path: '/settings'
		}),
		deps
	);
	expect(response.status).toBe(202);
	expect(await response.json()).toMatchObject({ ok: true, status: 'queued' });
	expect(bucket.objects.size).toBe(1);
	expect(rows).toHaveLength(1);
	expect(rows[0]!.sql).toContain('INSERT OR IGNORE INTO hub_home_chat');
	expect(ring).toHaveBeenCalledTimes(1);
});
