import { expect, test } from 'vitest';
import {
	MAX_PROTOTYPE_HTML_BYTES,
	PrototypeBundleRepository
} from '../../../src/repositories/projects-sessions/PrototypeBundleRepository';
import type { PrototypeBucket } from '../../../src/repositories/projects-sessions/PrototypeBundleRepository.types';
import { hubHash } from '../../../src/utils/development-tooling/hubJson';

type Entry = { bytes: Uint8Array; etag: string };

const matchesIf = (existing: Entry | undefined, cond?: R2Conditional) =>
	!(cond?.etagDoesNotMatch === '*' && existing) &&
	(cond?.etagMatches === undefined || existing?.etag === cond.etagMatches);

function conditionalBucket() {
	const objects = new Map<string, Entry>();
	let seq = 0;
	let beforePut: ((key: string) => void) | null = null;
	const put = async (key: string, value: string | Uint8Array, options?: R2PutOptions) => {
		beforePut?.(key);
		if (!matchesIf(objects.get(key), options?.onlyIf as R2Conditional | undefined)) return null;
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
	return {
		objects,
		get,
		put,
		onBeforePut: (fn: ((key: string) => void) | null) => {
			beforePut = fn;
		}
	} as unknown as PrototypeBucket & {
		objects: Map<string, Entry>;
		onBeforePut: (fn: ((key: string) => void) | null) => void;
	};
}

const repoFor = (bucket: PrototypeBucket, owner = 'owner-1', now = () => Date.UTC(2026, 11, 20)) =>
	new PrototypeBundleRepository({ bucket, ownerId: owner, now });
const html = (label: string) => `<!doctype html><html><body><p>${label}</p></body></html>`;
const imp = async (project: string, name: string, body: string, previous: string | null) => ({
	project,
	name,
	html: body,
	previous,
	sha256: await hubHash(body)
});

test('stores bundles per hashed owner and lists sorted accented names', async () => {
	const bucket = conditionalBucket();
	const [repo, other, ownerHash] = [
		repoFor(bucket),
		repoFor(bucket, 'owner-2'),
		await hubHash('owner-1')
	];
	const [nudge, elan] = [html('Nudge'), html('Élan')];
	expect(await repo.listProjects()).toEqual([]);
	const n = await repo.importRevision(await imp('nudge', 'Nudge', nudge, null));
	const e = await repo.importRevision(await imp('elan', 'Élan', elan, null));
	expect(await repo.listProjects()).toEqual([e, n]);
	expect(await other.listProjects()).toEqual([]);
	expect(
		bucket.objects.has(`prototypes/v1/${ownerHash}/output/prototypes/${e.revision}/index.html`)
	).toBe(true);
	expect(
		bucket.objects.has(`prototypes/v1/${ownerHash}/output/prototypes/${e.revision}/metadata.json`)
	).toBe(true);
	expect(await repo.readProject('elan')).toEqual({ ...e, html: elan, messages: [] });
});

test('enforces 1 MiB UTF-8 cap, HTML validity, and SHA-256 verification', async () => {
	const repo = repoFor(conditionalBucket());
	const exact = `<html>${'a'.repeat(MAX_PROTOTYPE_HTML_BYTES - 13)}</html>`;
	const fit = await repo.importRevision(await imp('fit', 'Fit', exact, null));
	expect(fit.revision).toBe(await hubHash(exact));
	const over = `<html>${'é'.repeat(Math.ceil((MAX_PROTOTYPE_HTML_BYTES - 12) / 2))}</html>`;
	await expect(repo.importRevision(await imp('over', 'Over', over, null))).rejects.toMatchObject({
		code: 'artifact-too-large'
	});
	await expect(
		repo.importRevision(await imp('plain', 'Plain', 'plain', null))
	).rejects.toMatchObject({ code: 'invalid-input' });
	await expect(
		repo.importRevision({ ...(await imp('bad', 'Bad', html('ok'), null)), sha256: '0'.repeat(64) })
	).rejects.toMatchObject({ code: 'invalid-input' });
});

test('enforces etag preconditions, idempotent retries, and corrupt detection', async () => {
	const bucket = conditionalBucket();
	const repo = repoFor(bucket);
	const [v1, v2, v3] = [html('v1'), html('v2'), html('v3')];
	const [h1, h2] = [await hubHash(v1), await hubHash(v2)];
	await expect(repo.importRevision(await imp('fluora', 'Fluora', v1, h2))).rejects.toMatchObject({
		code: 'revision-mismatch'
	});
	await repo.importRevision(await imp('fluora', 'Fluora', v1, null));
	expect(await repo.importRevision(await imp('fluora', 'Renamed', v1, null))).toEqual({
		project: 'fluora',
		name: 'Fluora',
		revision: h1
	});
	await repo.importRevision(await imp('fluora', 'Fluora', v2, h1));
	await expect(repo.importRevision(await imp('fluora', 'Fluora', v3, h1))).rejects.toMatchObject({
		code: 'revision-mismatch'
	});
	const ownerHash = await hubHash('owner-1');
	const curKey = `prototypes/v1/${ownerHash}/output/prototypes/projects/fluora/current.json`;
	bucket.onBeforePut((k) => {
		if (k === curKey)
			bucket.objects.set(curKey, {
				bytes: new TextEncoder().encode(
					JSON.stringify({ project: 'fluora', name: 'Fluora', revision: h1, updatedAt: '' })
				),
				etag: 'etag-racer'
			});
	});
	await expect(repo.importRevision(await imp('fluora', 'Fluora', v3, h2))).rejects.toMatchObject({
		code: 'revision-mismatch'
	});
	bucket.onBeforePut(null);
	bucket.objects.set(`prototypes/v1/${ownerHash}/output/prototypes/${h1}/index.html`, {
		bytes: new TextEncoder().encode('<html>tampered</html>'),
		etag: 'etag-bad'
	});
	await expect(repo.readProject('fluora')).rejects.toMatchObject({ code: 'artifact-corrupt' });
});

test('deduplicates comment requestId and rejects missing project or conflicting writes', async () => {
	const repo = repoFor(conditionalBucket(), 'owner-1', () => Date.UTC(2026, 11, 20, 12, 0, 0));
	const [v1, h1, r1, r2] = [
		html('v1'),
		await hubHash(html('v1')),
		crypto.randomUUID(),
		crypto.randomUUID()
	];
	const note = { project: 'nudge', revision: h1, text: 'Note', requestId: r1 };
	await expect(
		repo.recordComment({ ...note, project: 'missing' }, 'owner-1')
	).rejects.toMatchObject({
		code: 'not-found'
	});
	await repo.importRevision(await imp('nudge', 'Nudge', v1, null));
	expect(await repo.recordComment(note, 'owner-1')).toEqual({ ok: true });
	expect(await repo.recordComment(note, 'owner-1')).toEqual({ ok: true });
	await expect(repo.recordComment({ ...note, text: 'Alt' }, 'owner-1')).rejects.toMatchObject({
		code: 'request-conflict'
	});
	const badReply = { ...note, requestId: r2, threadId: crypto.randomUUID() };
	await expect(repo.recordComment(badReply, 'owner-1')).rejects.toMatchObject({
		code: 'anchor-conflict'
	});
});

test('appends thread replies, hides internal fields, and blocks stale comments', async () => {
	let now = Date.UTC(2026, 11, 20, 12, 0, 0);
	const repo = repoFor(conditionalBucket(), 'owner-1', () => now);
	const [v1, v2] = [html('v1'), html('v2')];
	const [h1, r1, r2, r3] = [
		await hubHash(v1),
		crypto.randomUUID(),
		crypto.randomUUID(),
		crypto.randomUUID()
	];
	await repo.importRevision(await imp('nudge', 'Nudge', v1, null));
	const note = { project: 'nudge', revision: h1, text: 'Note', requestId: r1 };
	await repo.recordComment(note, 'owner-1');
	const [first] = (await repo.readProject('nudge')).messages;
	expect(first).toMatchObject({ revision: h1, text: 'Note', at: '2026-12-20T12:00:00.000Z' });
	expect('requestId' in first || 'actorId' in first).toBe(false);
	now += 1000;
	await repo.recordComment(
		{ ...note, text: 'Reply', requestId: r2, threadId: first.threadId },
		'owner-1'
	);
	expect((await repo.readProject('nudge')).messages.map((m) => m.threadId)).toEqual([
		first.threadId,
		first.threadId
	]);
	await repo.importRevision(await imp('nudge', 'Nudge', v2, h1));
	expect(await repo.recordComment(note, 'owner-1')).toEqual({ ok: true });
	await expect(
		repo.recordComment({ ...note, text: 'Late', requestId: r3 }, 'owner-1')
	).rejects.toMatchObject({ code: 'revision-mismatch' });
});
