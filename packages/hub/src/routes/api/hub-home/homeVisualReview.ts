import { z } from 'zod';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { homeKey } from './homeStore';
import type { HomeDeps } from './homePolicy.types';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const png = z
	.string()
	.max(4000000)
	.regex(/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/);
const review = z.strictObject({
	id: z
		.string()
		.max(200)
		.regex(/^(component|page)-[\w.-]+-(phone|desktop)$/),
	version: z.string().min(1).max(128),
	partHash: hash,
	prototypeHash: hash,
	reference: png,
	actual: png,
	diff: png,
	build: z
		.strictObject({ previous: hash.nullable(), design: hash, match: z.number().min(0).max(100) })
		.optional()
});
const decision = z.strictObject({
	candidate: review.optional(),
	key: hash,
	action: z.enum(['approve', 'reject'])
});
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
async function keyFor(data: unknown) {
	const bytes = new TextEncoder().encode(JSON.stringify(data));
	const hash = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}

// serveHubHome authenticates the configured owner before dispatch. Only browser sessions decide.
export async function visualReview(
	request: Request,
	deps: HomeDeps,
	actor: string,
	native: boolean
) {
	const bucket = deps.bucket;
	if (!bucket) return json(null, 503);
	const prefix = (await homeKey(actor)) + '/visual/';
	const current = await bucket.get(prefix + 'pending');
	const pending = current ? review.parse(JSON.parse(await current.text())) : null;
	const key = pending ? await keyFor(pending) : null;
	if (native && request.method === 'PUT')
		return publishReview(request, bucket, { prefix, key, etag: current?.etag });
	if (native) return json(null, 405);
	return ownerReview(request, bucket, { prefix, key, pending, actor, now: deps.now });
}
async function publishReview(
	request: Request,
	bucket: NonNullable<HomeDeps['bucket']>,
	{ prefix, key, etag }: { prefix: string; key: string | null; etag?: string }
) {
	const input = JSON.parse(await readOverviewText(request, 12500000));
	if (input?.lookup) {
		const { lookup } = z.strictObject({ lookup: z.array(hash).min(1).max(32) }).parse(input);
		const records = await Promise.all(
			lookup.map(async (id) => {
				const stored = await bucket.get(prefix + id);
				if (!stored) return null;
				const record = JSON.parse(await stored.text());
				if (record.build && record.action === 'approve') {
					const active = await bucket.get(prefix + 'build/' + record.id);
					if (!active || JSON.parse(await active.text()).key !== id) return null;
				}
				return record;
			})
		);
		return json({ records: records.filter(Boolean) });
	}
	const next = review.parse(input);
	const nextKey = await keyFor(next);
	const receipt = await bucket.get(prefix + nextKey);
	if (receipt) {
		const result = JSON.parse(await receipt.text());
		if (
			next.build &&
			result.action === 'approve' &&
			!(await updateBuild(bucket, prefix, next, result))
		)
			return json(null, 409);
		return json(result);
	}
	if (key === nextKey) return json(null);
	if (key && !(await bucket.get(prefix + key))) return json(null, 409);
	const onlyIf = etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' };
	const saved = await bucket.put(prefix + 'pending', JSON.stringify(next), { onlyIf });
	return json(null, saved ? 200 : 409);
}

async function ownerReview(
	request: Request,
	bucket: NonNullable<HomeDeps['bucket']>,
	{
		prefix,
		key,
		pending,
		actor,
		now
	}: {
		prefix: string;
		key: string | null;
		pending: z.infer<typeof review> | null;
		actor: string;
		now: number;
	}
) {
	if (request.method === 'GET') {
		if (!key || (await bucket.get(prefix + key))) return json(null);
		return json({ key, ...pending });
	}
	if (request.method !== 'PUT') return json(null, 405);
	if (request.headers.get('origin') !== new URL(request.url).origin) return json(null, 403);
	const choice = decision.parse(JSON.parse(await readOverviewText(request, 12500512)));
	// Owner-imported batches can only initialize a passing reference. Never replace
	// an existing build, grant a pixel exception, or trust an imported actor.
	if (choice.candidate) {
		pending = choice.candidate;
		if (
			!pending.build ||
			pending.build.previous !== null ||
			pending.build.match < 90 ||
			!/^(page-|component-AppShell-)/.test(pending.id)
		)
			return json(null, 409);
		key = await keyFor(pending);
	}
	if (!pending || choice.key !== key || (await bucket.get(prefix + key))) return json(null, 409);
	const { id, version, partHash, prototypeHash } = pending;
	const record = {
		key,
		action: choice.action,
		id,
		version,
		partHash,
		prototypeHash,
		actor,
		at: new Date(now).toISOString(),
		scope: pending.build ? 'build-reference' : 'exact-pixel-difference',
		build: pending.build
	};
	if (pending.build && choice.action === 'approve') {
		const current = await bucket.get(prefix + 'build/' + id);
		if ((current ? JSON.parse(await current.text()).key : null) !== pending.build.previous)
			return json(null, 409);
	}
	// The immutable choice wins before any baseline is replaced. A concurrent reject cannot publish pixels.
	const stored = await bucket.put(prefix + key, JSON.stringify(record), {
		onlyIf: { etagDoesNotMatch: '*' }
	});
	if (!stored) return json(null, 409);
	if (
		pending.build &&
		choice.action === 'approve' &&
		!(await updateBuild(bucket, prefix, pending, record))
	)
		return json(null, 409);
	return json(record);
}

async function updateBuild(
	bucket: NonNullable<HomeDeps['bucket']>,
	prefix: string,
	pending: z.infer<typeof review>,
	record: { key: string | null }
) {
	const path = prefix + 'build/' + pending.id;
	const current = await bucket.get(path);
	const previous = current ? JSON.parse(await current.text()).key : null;
	if (previous === record.key) return true;
	if (previous !== pending.build?.previous) return false;
	const onlyIf = current ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' };
	return !!(await bucket.put(path, JSON.stringify({ ...record, actual: pending.actual }), {
		onlyIf
	}));
}
