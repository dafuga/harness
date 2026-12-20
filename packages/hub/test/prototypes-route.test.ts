import { expect, test } from 'vitest';
import { HUB_API_FACTORY_BINDINGS } from '../src/lib/factories/hubApiFactoryDispatch';
import { servePrototypeImports } from '../src/routes/api/prototypes/servePrototypes';
import type {
	PrototypeBucket,
	PrototypeImportsDeps
} from '../src/repositories/projects-sessions/PrototypeBundleRepository.types';
import { SESSION_COOKIE } from '../src/utils/accounts-access/authCookies';
import { hubHash } from '../src/utils/development-tooling/hubJson';
import { ORIGIN } from './support/authFixture';
import { OTHER, OWNER, overviewFixture } from './support/trackerOverviewFixture';

const URL_IMPORTS = ORIGIN + '/api/prototypes/imports';

function memBucket(): PrototypeBucket {
	const objects = new Map<string, { bytes: Uint8Array; etag: string }>();
	let seq = 0;
	return {
		async get(key: string) {
			const e = objects.get(key);
			return e
				? ({ etag: e.etag, text: async () => new TextDecoder().decode(e.bytes) } as R2ObjectBody)
				: null;
		},
		async put(key: string, value: string | Uint8Array, options?: R2PutOptions) {
			const existing = objects.get(key);
			const cond = options?.onlyIf as R2Conditional | undefined;
			const ok =
				!(cond?.etagDoesNotMatch === '*' && existing) &&
				(cond?.etagMatches === undefined || existing?.etag === cond.etagMatches);
			if (!ok) return null;
			const raw =
				typeof value === 'string' ? new TextEncoder().encode(value) : (value as Uint8Array);
			const etag = `etag-${++seq}`;
			objects.set(key, { bytes: new Uint8Array(raw), etag });
			return { key, etag } as R2Object;
		}
	} as unknown as PrototypeBucket;
}

function fixture() {
	const base = overviewFixture();
	const bucket = memBucket();
	const deps = (): PrototypeImportsDeps => ({
		...base.homeDeps(),
		bucket,
		now: () => Date.UTC(2026, 11, 20, 12)
	});
	const browser = async (actor = OWNER, origin = ORIGIN) => ({
		cookie: `${SESSION_COOKIE}=${await base.browser(actor)}`,
		origin,
		'content-type': 'application/json'
	});
	const native = async (resource: 'projects' | 'reviews' = 'projects') => ({
		authorization: `Bearer ${await base.native(OWNER, resource)}`,
		'content-type': 'application/json'
	});
	const call = (req: Request, override: PrototypeImportsDeps = deps()) =>
		servePrototypeImports(req, override);
	const post = (headers: Record<string, string>, body: BodyInit, override?: PrototypeImportsDeps) =>
		call(new Request(URL_IMPORTS, { method: 'POST', headers, body }), override);
	return { deps, browser, native, call, post };
}

const importJson = async (html: string, extra: object = {}) =>
	JSON.stringify({
		action: 'import',
		project: 'elan',
		name: 'Élan',
		html,
		previous: null,
		sha256: await hubHash(html),
		...extra
	});

test('registers one prototype route for scoped reads and writes', () => {
	expect(
		HUB_API_FACTORY_BINDINGS.filter((b) => b.routes.includes('/api/prototypes/[plan]'))
	).toEqual([
		{
			factory: 'PrototypesServerFactory',
			routes: ['/api/prototypes/[plan]'],
			methods: ['GET', 'POST']
		}
	]);
});

test.each(['GET', 'POST'] as const)('prototype %s requires a session', async (method) => {
	const handlers = await import('../src/routes/api/prototypes/[plan]/+server');
	const res = await handlers[method]({
		request: new Request('https://hub.example/api/prototypes/page.tasks', { method }),
		params: { plan: 'page.tasks' }
	});
	expect(res.status).toBe(401);
	expect(await res.json()).toEqual({ error: 'session-required' });
});

test('imports route fails closed for missing owner, auth, scope, method, and bucket', async () => {
	const handlers = await import('../src/routes/api/prototypes/[plan]/+server');
	expect(
		(await handlers.GET({ request: new Request(URL_IMPORTS), params: { plan: 'imports' } })).status
	).toBe(404);
	const f = fixture();
	expect((await f.call(new Request(URL_IMPORTS))).status).toBe(401);
	expect((await f.call(new Request(ORIGIN + '/api/prototypes/%69mports'))).status).toBe(404);
	expect((await f.call(new Request(URL_IMPORTS, { headers: await f.browser(OTHER) }))).status).toBe(
		403
	);
	expect(
		(await f.call(new Request(URL_IMPORTS, { headers: await f.native('reviews') }))).status
	).toBe(401);
	const ownerH = await f.browser();
	expect((await f.call(new Request(URL_IMPORTS, { method: 'PUT', headers: ownerH }))).status).toBe(
		405
	);
	const noBucket = await f.call(new Request(URL_IMPORTS, { headers: ownerH }), {
		...f.deps(),
		bucket: undefined
	});
	expect(noBucket.status).toBe(503);
	expect(noBucket.headers.get('Cache-Control')).toBe('private, no-store');
});

test('blocks foreign origins and native imports', async () => {
	const f = fixture();
	const body = await importJson('<html><body>ok</body></html>');
	const foreign = await f.browser(OWNER, 'https://foreign.example');
	expect((await f.post(foreign, body)).status).toBe(401);
	const session = {
		kind: 'browser' as const,
		actor: OWNER,
		resource: 'projects',
		idHash: 'f',
		createdAt: 0,
		expiresAt: Date.now() + 60_000,
		revokedAt: null,
		parentHash: null
	};
	const depth = await f.post(foreign, body, {
		...f.deps(),
		sessions: { resolve: async () => session }
	});
	expect(depth.status).toBe(403);
	expect(await depth.json()).toEqual({ error: 'origin-denied' });
	expect((await f.post(await f.native(), body)).status).toBe(403);
});

test('accepts JSON-escaped 1 MiB HTML import and native revision comment round trip', async () => {
	const f = fixture();
	const escapedHtml = `<html><body>${'\\'.repeat(600_000)}</body></html>`;
	const sha = await hubHash(escapedHtml);
	const raw = await importJson(escapedHtml);
	expect(new TextEncoder().encode(raw).byteLength).toBeGreaterThan(1_048_576);
	const imp = await f.post(await f.browser(), raw);
	expect(imp.status).toBe(200);
	expect(await imp.json()).toEqual({ project: 'elan', name: 'Élan', revision: sha });
	expect(imp.headers.get('Referrer-Policy')).toBe('no-referrer');
	const nativeH = await f.native();
	const comment = JSON.stringify({
		action: 'comment',
		project: 'elan',
		revision: sha,
		text: 'Spacing check',
		requestId: crypto.randomUUID()
	});
	expect(await (await f.post(nativeH, comment)).json()).toEqual({ ok: true });
	expect(await (await f.call(new Request(URL_IMPORTS, { headers: nativeH }))).json()).toEqual({
		projects: [{ project: 'elan', name: 'Élan', revision: sha }]
	});
	const read = (await (
		await f.call(new Request(URL_IMPORTS + '?project=elan', { headers: nativeH }))
	).json()) as { html: string; messages: Array<{ text: string; at: string }> };
	expect(read.html).toBe(escapedHtml);
	expect(read.messages[0].text).toBe('Spacing check');
	expect(Number.isNaN(Date.parse(read.messages[0].at))).toBe(false);
});

test('rejects invalid queries, non-JSON, spoofed fields, and oversized streams', async () => {
	const f = fixture();
	const ownerH = await f.browser();
	expect(
		(await f.call(new Request(URL_IMPORTS + '?project=BadSlug', { headers: ownerH }))).status
	).toBe(400);
	expect(
		(await f.call(new Request(URL_IMPORTS + '?project=elan&x=1', { headers: ownerH }))).status
	).toBe(400);
	expect((await f.post({ ...ownerH, 'content-type': 'text/plain' }, '{}')).status).toBe(400);
	const spoof = await importJson('<html><body>ok</body></html>', { actor: OTHER });
	expect((await f.post(ownerH, spoof)).status).toBe(400);
	const stream = new ReadableStream<Uint8Array>({
		start(c) {
			const chunk = new Uint8Array(512 * 1024).fill(0x61);
			for (let i = 0; i < 14; i++) c.enqueue(chunk);
			c.close();
		}
	});
	const over = new Request(URL_IMPORTS, {
		method: 'POST',
		headers: ownerH,
		body: stream,
		duplex: 'half'
	} as RequestInit);
	expect((await f.call(over)).status).toBe(413);
	const bigNative = new Request(URL_IMPORTS, {
		method: 'POST',
		headers: await f.native(),
		body: JSON.stringify({
			action: 'comment',
			project: 'elan',
			revision: 'a'.repeat(64),
			text: 'x'.repeat(70_000),
			requestId: crypto.randomUUID()
		})
	});
	expect((await f.call(bigNative)).status).toBe(413);
});
