import { expect, test } from 'vitest';
import {
	platformsAccessSession,
	platformsActor,
	platformsReplies
} from '../../src/lib/factories/PlatformsServerFactory.access';
import { servePlatformsServer } from '../../src/routes/api/projects/[project]/platforms/servePlatforms';

const OWNER = 'synthetic-owner';
const URL_LIST = 'https://hub.example/api/projects/harness/platforms';
type Session = NonNullable<Parameters<typeof platformsAccessSession>[0]>;

const session = (id: string | undefined, kind = 'browser', resource = 'projects') =>
	({ actor: { id }, kind, resource }) as unknown as Session;

const actorId = async (ownerId: string | undefined, found: Session | null) =>
	(
		await platformsActor(new Request(URL_LIST), {
			ownerId,
			sessions: { resolve: async () => found }
		})
	)?.actorId ?? null;

test('the session mapping trims the actor id and keeps kind and resource', () => {
	expect(platformsAccessSession(session(` ${OWNER} `, 'native'))).toEqual({
		actor: { id: OWNER },
		kind: 'native',
		resource: 'projects'
	});
	expect(platformsAccessSession(session(undefined))?.actor.id).toBe('');
	expect(platformsAccessSession(null)).toBeNull();
});

test('only the owner in a browser or a projects app session acts', async () => {
	for (const found of [session(OWNER), session(OWNER, 'browser', 'reviews')])
		expect(await actorId(OWNER, found)).toBe(OWNER);
	expect(await actorId(` ${OWNER} `, session(` ${OWNER} `, 'native'))).toBe(OWNER);
	for (const found of [
		null,
		session(OWNER, 'native', 'reviews'),
		session(OWNER, 'device'),
		session('synthetic-other'),
		session('   '),
		session(''),
		session(undefined)
	])
		expect(await actorId(OWNER, found)).toBeNull();
	expect(
		await platformsActor(new Request(URL_LIST), { ownerId: OWNER, sessions: null })
	).toBeNull();
});

test('without a configured owner any signed-in actor acts, and a blank owner asks no one', async () => {
	expect(await actorId(undefined, session('synthetic-other'))).toBe('synthetic-other');
	expect(await actorId(undefined, session('   '))).toBeNull();
	expect(await actorId(undefined, session(undefined))).toBeNull();
	let lookups = 0;
	const sessions = { resolve: async () => (lookups++, session(OWNER)) };
	for (const ownerId of ['', '   '])
		expect(await platformsActor(new Request(URL_LIST), { ownerId, sessions })).toBeNull();
	expect(lookups).toBe(0);
});

test('each refusal has its exact reply', async () => {
	const names = ['hidden', 'method', 'input', 'origin', 'mismatch', 'unavailable'] as const;
	const replies = await Promise.all(
		names.map(async (name) => {
			const response = platformsReplies.refuse(name);
			return [response.status, await response.json()];
		})
	);
	expect(replies).toEqual([
		[404, { error: 'not-found' }],
		[405, { error: 'method-denied' }],
		[400, { error: 'invalid-input' }],
		[403, { error: 'origin-denied' }],
		[409, { error: 'PROJECT_COMMIT_MISMATCH' }],
		[503, { error: 'unavailable' }]
	]);
});

test('whole line: success, a private refusal and a failed project lookup', async () => {
	const project = {
		source: 'deployed-hub' as const,
		projectId: 'harness',
		ownerId: OWNER,
		name: 'Harness',
		revision: 'a'.repeat(40),
		allowedHosts: ['hub.example'],
		appProject: null
	};
	const list = (found: Session, resolveProject: () => Promise<typeof project>) =>
		servePlatformsServer(
			new Request(URL_LIST),
			'list',
			{ ownerId: OWNER, sessions: { resolve: async () => found }, resolveProject },
			{ project: 'harness' }
		);
	const allowed = await list(session(OWNER), async () => project);
	expect(allowed.status).toBe(200);
	expect(await allowed.json()).toMatchObject({ projectId: 'harness', revision: 'a'.repeat(40) });
	const refused = await list(session('synthetic-other'), async () => project);
	expect([refused.status, await refused.json()]).toEqual([404, { error: 'not-found' }]);
	expect(refused.headers.get('cache-control')).toBe('private, no-store');
	expect(refused.headers.get('x-content-type-options')).toBe('nosniff');
	const failed = await list(session(OWNER), async () => {
		throw new Error('store');
	});
	expect([failed.status, await failed.json()]).toEqual([503, { error: 'unavailable' }]);
});
