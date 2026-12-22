import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { z } from 'zod';
import { hubHash } from '../../utils/development-tooling/hubJson';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { bindings, decide, Outage, readMap, type Binding } from './PlansServerFactory.github';

class Conflict extends Error {}

/** The owner with project scope. Anyone else is told the map is missing. */
const access = checkAccess({ who: 'owner', allow: [{ resource: 'projects' }] });
export type MapSession = { actor: { id: string }; kind: string; resource?: string };
export const mayUseMaps = (session: MapSession, owner: string | undefined): boolean =>
	access(session, owner).allowed;
const once = applyChangeOnce({ revision: 'none', journalPrefix: '', fence: false });
const confirmation = z.strictObject({
	confirmed: z.literal(true),
	revision: z.string().regex(/^[a-f0-9]{64}$/)
});
const reply = confirmation.extend({
	close: z.literal(true),
	answer: z.string().trim().min(1).max(8000)
});
const { json } = respond({ refusals: {} });
export const denied = () => json({ error: 'denied' }, 403);
export const missing = () => json({ error: 'not-found' }, 404);
export const unavailable = () => json({ error: 'unavailable' }, 503);
type Scope = {
	owner: string;
	session: MapSession;
	task: string;
	project: string | null;
	updatedAt: string;
	configuration: unknown;
	bucket: R2Bucket;
};

async function input(request: Request, answer: boolean) {
	try {
		const data = JSON.parse(await readOverviewText(request, 32768));
		return answer ? reply.parse(data) : confirmation.parse(data);
	} catch {
		return null;
	}
}

async function getMap(scope: Scope, b: Binding, approval: string) {
	const key =
		'wayfinder/cache/' +
		(await hubHash(JSON.stringify([scope.owner, b.task, b.project, b.repo, b.map, b.userId])));
	try {
		const map = await readMap(b, scope.updatedAt);
		const { content, ...visible } = map;
		const approved =
			(await scope.bucket.head(approval + content))?.customMetadata?.status === 'verified';
		const snapshot = { ...visible, approved };
		await scope.bucket.put(key, JSON.stringify(snapshot));
		return json(snapshot);
	} catch (error) {
		if (!(error instanceof Outage)) throw error;
		const stored = await scope.bucket.get(key);
		if (!stored) return unavailable();
		return json({ ...JSON.parse(await stored.text()), stale: true, canWrite: false });
	}
}

async function write(
	request: Request,
	scope: Scope,
	b: Binding,
	target: { id?: number; key: string }
) {
	const { id } = target;
	if (!b.write) return denied();
	const data = await input(request, id !== undefined);
	if (!data) return json({ error: 'invalid-input' }, 400);
	const map = await readMap(b, scope.updatedAt);
	if (!map.canWrite || map.revision !== data.revision) throw new Conflict();
	if (id !== undefined && !map.tickets.some((t) => t.id === id && t.state === 'open'))
		throw new Conflict();
	const key = id === undefined ? target.key + map.content : target.key;
	await reserve(scope.bucket, key);
	return confirm(scope.bucket, key, () =>
		decide(b, map, id ?? b.map, 'answer' in data ? String(data.answer) : undefined)
	);
}
/**
 * One decision per request. A decision already reserved is never taken again; the conditional
 * write is the single step that settles two requests arriving together.
 */
async function reserve(bucket: R2Bucket, key: string) {
	const prior = await bucket.head(key);
	const decision = once(
		{ id: key, hash: key, payload: null },
		{
			find: () => (prior ? { hash: key, answer: null } : undefined),
			read: () => ({ state: null, revision: 0 }),
			write: () => ({ revision: 0 })
		},
		() => ({ ok: true, state: null, answer: null })
	);
	const reserved =
		decision.applied &&
		(await bucket.put(key, 'pending', { onlyIf: new Headers({ 'If-None-Match': '*' }) }));
	if (!reserved) throw new Conflict();
}

async function confirm(bucket: R2Bucket, key: string, send: () => ReturnType<typeof decide>) {
	// An ambiguous host result must never unlock an automatic replay.
	try {
		const receipt = await send();
		await bucket.put(key, JSON.stringify(receipt), {
			customMetadata: { status: 'verified' }
		});
		return json({ receipt });
	} catch {
		return json({ error: 'unconfirmed' }, 503);
	}
}

export async function serveMap(request: Request, scope: Scope, id?: number) {
	if (!mayUseMaps(scope.session, scope.owner) || !scope.project) return missing();
	try {
		const matches = bindings
			.parse(scope.configuration)
			.filter((b) => b.task === scope.task && b.project === scope.project);
		if (matches.length !== 1) return missing();
		const b = matches[0];
		const key =
			'wayfinder/decision/' +
			(await hubHash(
				JSON.stringify([b.repo.toLowerCase(), id ?? b.map, id ? 'answer' : 'approve'])
			));
		if (request.method === 'GET') return await getMap(scope, b, key);

		return await write(request, scope, b, { id, key });
	} catch (error) {
		return error instanceof Conflict ? json({ error: 'conflict' }, 409) : unavailable();
	}
}
