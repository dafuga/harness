import { expect, test } from 'vitest';
import { PrototypeBundleRepository } from '../../../src/repositories/projects-sessions/PrototypeBundleRepository';
import type { PrototypeBucket } from '../../../src/repositories/projects-sessions/PrototypeBundleRepository.types';
import { hubHash } from '../../../src/utils/development-tooling/hubJson';

type Entry = { bytes: Uint8Array; etag: string };
const html = (label: string) => `<!doctype html><html><body><p>${label}</p></body></html>`;
const imp = async (project: string, name: string, body: string, previous: string | null) => ({
	project,
	name,
	html: body,
	previous,
	sha256: await hubHash(body)
});

function createBucket(withList = false) {
	const objects = new Map<string, Entry>();
	let seq = 0;
	const put = async (key: string, value: string | Uint8Array) => {
		const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
		const etag = `etag-${++seq}`;
		objects.set(key, { bytes: new Uint8Array(bytes), etag });
		return { key, etag };
	};
	const get = async (key: string) => {
		const entry = objects.get(key);
		return entry
			? { etag: entry.etag, text: async () => new TextDecoder().decode(entry.bytes) }
			: null;
	};
	const list = async (options?: R2ListOptions) => {
		const prefix = options?.prefix ?? '';
		const delimiter = options?.delimiter;
		const delimited = new Set<string>();
		const matched: Array<{ key: string }> = [];
		for (const key of objects.keys()) {
			if (!key.startsWith(prefix)) continue;
			const rest = key.slice(prefix.length);
			const slash = delimiter ? rest.indexOf(delimiter) : -1;
			if (delimiter && slash >= 0) delimited.add(prefix + rest.slice(0, slash + 1));
			else matched.push({ key });
		}
		return { objects: matched, delimitedPrefixes: [...delimited], truncated: false };
	};
	return { objects, get, put, ...(withList ? { list } : {}) } as unknown as PrototypeBucket & {
		objects: Map<string, Entry>;
		get: PrototypeBucket['get'];
		put: PrototypeBucket['put'];
	};
}

function putRaw(bucket: { objects: Map<string, Entry> }, key: string, value: unknown) {
	const text = typeof value === 'string' ? value : JSON.stringify(value);
	bucket.objects.set(key, { bytes: new TextEncoder().encode(text), etag: `seed-${key}` });
}

test('exposes history newest-first, hides storage metadata, and isolates cross-project reads', async () => {
	let now = Date.UTC(2026, 11, 20, 10, 0, 0);
	const bucket = createBucket();
	const repo = new PrototypeBundleRepository({ bucket, ownerId: 'owner-1', now: () => now });
	const other = new PrototypeBundleRepository({ bucket, ownerId: 'owner-2', now: () => now });
	const [v1, v2, foreign] = [html('v1'), html('v2'), html('foreign')];
	const [h1, h2, hForeign] = await Promise.all([hubHash(v1), hubHash(v2), hubHash(foreign)]);
	await repo.importRevision(await imp('elan', 'Élan Old', v1, null));
	now += 60_000;
	await repo.importRevision(await imp('elan', 'Élan', v2, h1));
	await repo.importRevision(await imp('nudge', 'Nudge', foreign, null));
	const history = await repo.listRevisions('elan');
	expect(history).toMatchObject({ project: 'elan', name: 'Élan', latestRevision: h2 });
	expect(history.revisions.map((r) => [r.revision, r.name, r.latest])).toEqual([
		[h2, 'Élan', true],
		[h1, 'Élan Old', false]
	]);
	const raw = JSON.stringify(history);
	for (const leak of ['owner-1', await hubHash('owner-1'), 'prototypes/v1/', 'etag', 'actorId'])
		expect(raw).not.toContain(leak);
	await expect(repo.readRevision('elan', hForeign)).rejects.toMatchObject({ code: 'not-found' });
	await expect(other.readRevision('elan', h1)).rejects.toMatchObject({ code: 'not-found' });
	await expect(repo.listRevisions('missing')).rejects.toMatchObject({ code: 'not-found' });
});

test('pins owner comments to each immutable revision and rejects cross-revision thread replies', async () => {
	let now = Date.UTC(2026, 11, 20, 10, 0, 0);
	const bucket = createBucket();
	const repo = new PrototypeBundleRepository({ bucket, ownerId: 'owner-1', now: () => now });
	const [v1, v2] = [html('v1'), html('v2')];
	const [h1, h2] = await Promise.all([hubHash(v1), hubHash(v2)]);
	await repo.importRevision(await imp('elan', 'Élan', v1, null));
	await repo.recordComment(
		{ project: 'elan', revision: h1, text: 'Pinned v1', requestId: crypto.randomUUID() },
		'owner-1'
	);
	const [v1Msg] = (await repo.readProject('elan')).messages;
	now += 60_000;
	await repo.importRevision(await imp('elan', 'Élan', v2, h1));
	await repo.recordComment(
		{ project: 'elan', revision: h2, text: 'Pinned v2', requestId: crypto.randomUUID() },
		'owner-1'
	);
	await expect(
		repo.recordComment(
			{
				project: 'elan',
				revision: h2,
				text: 'Cross-rev reply',
				requestId: crypto.randomUUID(),
				threadId: v1Msg.threadId
			},
			'owner-1'
		)
	).rejects.toMatchObject({ code: 'anchor-conflict' });
	const oldView = await repo.readRevision('elan', h1);
	expect(oldView).toMatchObject({ revision: h1, latestRevision: h2, latest: false, html: v1 });
	expect(oldView.messages.map((m) => m.text)).toEqual(['Pinned v1']);
	expect((await repo.readRevision('elan', h2)).messages.map((m) => m.text)).toEqual(['Pinned v2']);
	const hist = await repo.listRevisions('elan');
	expect(hist.revisions.map((r) => [r.revision, r.commentCount])).toEqual([
		[h2, 1],
		[h1, 1]
	]);
});

test('discovers old imports without history.json from metadata list and backfills on write', async () => {
	const bucket = createBucket(true);
	const root = `prototypes/v1/${await hubHash('owner-1')}/output/prototypes`;
	const [v1, v2, v3, other] = [html('old-1'), html('old-2'), html('new-3'), html('other')];
	const [h1, h2, h3, hOther] = await Promise.all([
		hubHash(v1),
		hubHash(v2),
		hubHash(v3),
		hubHash(other)
	]);
	const seedMeta = (meta: {
		hash: string;
		project: string;
		name: string;
		body: string;
		at: string;
	}) => {
		putRaw(bucket, `${root}/${meta.hash}/index.html`, meta.body);
		putRaw(bucket, `${root}/${meta.hash}/metadata.json`, {
			project: meta.project,
			name: meta.name,
			revision: meta.hash,
			bytes: meta.body.length,
			sha256: meta.hash,
			importedAt: meta.at
		});
	};
	seedMeta({ hash: h1, project: 'elan', name: 'Élan', body: v1, at: '2026-12-18T10:00:00.000Z' });
	seedMeta({ hash: h2, project: 'elan', name: 'Élan', body: v2, at: '2026-12-19T10:00:00.000Z' });
	seedMeta({
		hash: hOther,
		project: 'nudge',
		name: 'Nudge',
		body: other,
		at: '2026-12-19T11:00:00.000Z'
	});
	putRaw(bucket, `${root}/projects/elan/current.json`, {
		project: 'elan',
		name: 'Élan',
		revision: h2,
		updatedAt: '2026-12-19T10:00:00.000Z'
	});
	const repo = new PrototypeBundleRepository({
		bucket,
		ownerId: 'owner-1',
		now: () => Date.UTC(2026, 11, 20, 10, 0, 0)
	});
	expect((await repo.listRevisions('elan')).revisions.map((r) => r.revision)).toEqual([h2, h1]);
	expect((await repo.readRevision('elan', h1)).html).toBe(v1);
	await expect(repo.readRevision('elan', hOther)).rejects.toMatchObject({ code: 'not-found' });
	await repo.importRevision(await imp('elan', 'Élan', v3, h2));
	expect(bucket.objects.has(`${root}/projects/elan/history.json`)).toBe(true);
	expect((await repo.listRevisions('elan')).revisions.map((r) => r.revision)).toEqual([h3, h2, h1]);
});

test('discovers commented old import revision even without bucket.list', async () => {
	const bucket = createBucket(false);
	const root = `prototypes/v1/${await hubHash('owner-1')}/output/prototypes`;
	const [v1, v2] = [html('c-1'), html('c-2')];
	const [h1, h2] = await Promise.all([hubHash(v1), hubHash(v2)]);
	putRaw(bucket, `${root}/${h1}/index.html`, v1);
	putRaw(bucket, `${root}/${h2}/index.html`, v2);
	putRaw(bucket, `${root}/projects/elan/current.json`, {
		project: 'elan',
		name: 'Élan',
		revision: h2,
		updatedAt: '2026-12-19T10:00:00.000Z'
	});
	putRaw(bucket, `${root}/projects/elan/comments.json`, {
		messages: [
			{
				id: 'm1',
				threadId: 't1',
				revision: h1,
				text: 'Legacy',
				at: '2026-12-18T10:00:00.000Z',
				requestId: 'r1',
				actorId: 'owner-1'
			}
		]
	});
	const repo = new PrototypeBundleRepository({
		bucket,
		ownerId: 'owner-1',
		now: () => Date.UTC(2026, 11, 20, 10, 0, 0)
	});
	const history = await repo.listRevisions('elan');
	expect(history.revisions.map((r) => [r.revision, r.importedAt, r.commentCount])).toEqual([
		[h2, '2026-12-19T10:00:00.000Z', 0],
		[h1, null, 1]
	]);
	expect((await repo.readRevision('elan', h1)).html).toBe(v1);
});
