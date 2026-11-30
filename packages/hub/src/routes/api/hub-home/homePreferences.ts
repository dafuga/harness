import { z } from 'zod';
import { parseHomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope';
import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
import { ringAccount } from '../sync/syncAccount';
import { readOverviewText } from '../tracker-overview/trackerOverviewInput';
import type { OverviewBucket } from '../tracker-overview/trackerOverviewCache.types';
import { controlledChange } from './homePayload';
import { changeControlled, homeKey } from './homeStore';
import type { HomeDeps } from './homePolicy.types';

const agentsPath = '/api/hub-home/agents';
const scopePath = '/api/hub-home/scope';
const scopePrefix = 'hub-home-scope/v1/';
const scopeChange = z.object({ scope: z.enum(['work', 'personal', 'both']) }).strict();
const notFound = { status: 404, body: { error: 'not-found' } };

async function scopeKey(ownerId: string) {
	return scopePrefix + (await homeKey(ownerId)).split('/').at(-1);
}

/** The owner's Work, Personal or Both choice. Until one is made, Home shows both. */
export async function readHomeScope(bucket: OverviewBucket, ownerId: string): Promise<HomeScope> {
	const stored = await bucket.get(await scopeKey(ownerId));
	if (!stored) return 'both';
	try {
		return parseHomeScope(JSON.parse(await stored.text()));
	} catch {
		return 'both';
	}
}

/** Daniel adds or removes a session he controls himself; only those are listed under Agents. */
async function changeAgents(request: Request, bucket: OverviewBucket, actor: string) {
	const add = request.method === 'POST';
	if (!add && request.method !== 'DELETE') return notFound;
	const change = controlledChange.parse(JSON.parse(await readOverviewText(request, 1024)));
	const controlled = await changeControlled(bucket, actor, { id: change.id, add });
	return controlled
		? { status: 200, body: { controlled } }
		: { status: 409, body: { error: 'too-many' } };
}

/** The choice is kept per account, so it follows the owner from page to page and between devices. */
async function changeScope(request: Request, bucket: OverviewBucket, actor: string) {
	if (request.method !== 'POST') return notFound;
	const { scope } = scopeChange.parse(JSON.parse(await readOverviewText(request, 1024)));
	await bucket.put(await scopeKey(actor), JSON.stringify(scope), {
		httpMetadata: { contentType: 'application/json' }
	});
	return { status: 200, body: { scope } };
}

function preferenceChange(path: string) {
	if (path === agentsPath) return changeAgents;
	return path === scopePath ? changeScope : null;
}

/** What the signed-in owner chose for Home itself: the sessions listed as agents, and the switch. */
export async function changeHomePreference(
	request: Request,
	url: URL,
	deps: HomeDeps,
	actor: string
): Promise<{ status: number; body: unknown }> {
	const change = preferenceChange(url.pathname);
	if (!change) return notFound;
	if (!deps.bucket) return { status: 503, body: { error: 'unavailable' } };
	if (url.search) return notFound;
	const changed = await change(request, deps.bucket, actor);
	// Every other open device reads Home again and takes the new choice.
	if (changed.status === 200) await ringAccount(deps.accounts, actor, 'home');
	return changed;
}
