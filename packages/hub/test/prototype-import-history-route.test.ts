import { expect, test } from 'vitest';
import { PrototypesServerFactory } from '../src/lib/factories/PrototypesServerFactory';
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

async function seedFixture() {
	const base = overviewFixture();
	const bucket = memBucket();
	const deps: PrototypeImportsDeps = {
		...base.homeDeps(),
		bucket,
		now: () => Date.UTC(2026, 11, 20, 12)
	};
	const headers = async (actor = OWNER) => ({
		cookie: `${SESSION_COOKIE}=${await base.browser(actor)}`,
		origin: ORIGIN,
		'content-type': 'application/json'
	});
	const ownerH = await headers(OWNER);
	const otherH = await headers(OTHER);
	const call = (req: Request) => PrototypesServerFactory.imports(req, deps);
	const post = (body: object) =>
		call(new Request(URL_IMPORTS, { method: 'POST', headers: ownerH, body: JSON.stringify(body) }));
	const v1 = '<html><body>rev1</body></html>';
	const v2 = '<html><body>rev2</body></html>';
	const other = '<html><body>other</body></html>';
	const [h1, h2, hOther] = await Promise.all([hubHash(v1), hubHash(v2), hubHash(other)]);
	await post({
		action: 'import',
		project: 'elan',
		name: 'Élan',
		html: v1,
		previous: null,
		sha256: h1
	});
	await post({
		action: 'comment',
		project: 'elan',
		revision: h1,
		text: 'First note',
		requestId: crypto.randomUUID()
	});
	await post({
		action: 'import',
		project: 'elan',
		name: 'Élan',
		html: v2,
		previous: h1,
		sha256: h2
	});
	await post({
		action: 'import',
		project: 'nudge',
		name: 'Nudge',
		html: other,
		previous: null,
		sha256: hOther
	});
	return { call, ownerH, otherH, v1, h1, h2, hOther };
}

test('serves owner-only history and immutable revisions with private headers', async () => {
	const f = await seedFixture();
	const histRes = await f.call(
		new Request(URL_IMPORTS + '?project=elan&history=1', { headers: f.ownerH })
	);
	expect(histRes.status).toBe(200);
	expect(histRes.headers.get('Cache-Control')).toBe('private, no-store');
	expect(histRes.headers.get('Referrer-Policy')).toBe('no-referrer');
	expect(histRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
	const hist = (await histRes.json()) as {
		latestRevision: string;
		revisions: Array<{ revision: string; latest: boolean; commentCount: number }>;
	};
	expect(hist.latestRevision).toBe(f.h2);
	expect(hist.revisions.map((r) => [r.revision, r.latest, r.commentCount])).toEqual([
		[f.h2, true, 0],
		[f.h1, false, 1]
	]);
	const revRes = await f.call(
		new Request(URL_IMPORTS + `?project=elan&revision=${f.h1}`, { headers: f.ownerH })
	);
	expect(revRes.status).toBe(200);
	expect(revRes.headers.get('Cache-Control')).toBe('private, no-store');
	const rev = (await revRes.json()) as { messages: Array<{ revision: string; text: string }> };
	expect(rev).toMatchObject({ revision: f.h1, latestRevision: f.h2, latest: false, html: f.v1 });
	expect(rev.messages.map((m) => [m.revision, m.text])).toEqual([[f.h1, 'First note']]);
});

test('blocks cross-project probes, non-owners, anonymous requests, and malformed queries', async () => {
	const f = await seedFixture();
	const get = (query: string, headers?: Record<string, string>) =>
		f.call(new Request(URL_IMPORTS + query, headers ? { headers } : undefined));
	expect((await get(`?project=elan&revision=${f.hOther}`, f.ownerH)).status).toBe(404);
	expect((await get('?project=elan&history=1', f.otherH)).status).toBe(403);
	expect((await get('?project=elan&history=1')).status).toBe(401);
	for (const bad of [
		'?project=elan&history=2',
		'?project=elan&revision=bad',
		`?project=elan&history=1&revision=${f.h1}`,
		'?project=elan&project=nudge'
	]) {
		expect((await get(bad, f.ownerH)).status).toBe(400);
	}
});
