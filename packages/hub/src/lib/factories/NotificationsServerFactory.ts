import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { ZodError } from 'zod';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewInput';
import {
	quietInput,
	removalInput,
	reportInput,
	subscriptionInput
} from '../../routes/api/push/pushPayload';
import { verifiedSender } from '../../routes/api/push/pushSenderProof';
import {
	listSubscriptions,
	readQuiet,
	recordDelivery,
	removeSubscription,
	saveQuiet,
	saveSubscription
} from '../../routes/api/push/pushStore';
import type { PushOwner } from '../../routes/api/push/pushStore.types';
import type { PushDeps, ReadyPushDeps } from '../../routes/api/push/pushPolicy.types';
import { sameOrigin } from '../verification-evidence/server/auth/request-session-service/authHttp';

const browserAccess = checkAccess({ who: 'owner', allow: [{ kind: 'browser' }] });
const root = '/api/push';
const subscriptionPath = root + '/subscription';
const senderPath = root + '/sender';
const { json } = respond({ refusals: {} });
const notFound = () => json({ error: 'not-found' }, 404);
const body = async (request: Request) => JSON.parse(await readOverviewText(request, 4096));

/** Without the public key, owner, origin and database, notifications are not offered. */
function ready(deps: PushDeps): deps is ReadyPushDeps {
	return Boolean(deps.publicKey && deps.ownerId && deps.origin && deps.db);
}

/** Hub side of notification delivery. Tracker schedules sends and reports their outcomes here. */
export async function servePush(request: Request, deps: PushDeps): Promise<Response> {
	try {
		const url = new URL(request.url);
		if (url.search) return notFound();
		if (url.pathname === senderPath) return await manageSender(request, deps);
		return await manageBrowser(request, url.pathname, deps);
	} catch (cause) {
		if (cause instanceof ZodError || cause instanceof SyntaxError)
			return json({ error: 'invalid-input' }, 400);
		const response = hubHttpFailure(cause);
		response.headers.set('Cache-Control', 'private, no-store');
		response.headers.set('X-Content-Type-Options', 'nosniff');
		return response;
	}
}

/** Only the owner's signed-in browser, from the Hub's own origin, manages notifications. */
async function manageBrowser(request: Request, path: string, deps: PushDeps): Promise<Response> {
	const read = path === root && request.method === 'GET';
	if (!ready(deps) || !(await ownerBrowser(request, deps)))
		return read ? json({ available: false }) : notFound();
	const store = { db: deps.db, actor: deps.ownerId };
	if (read) return json(await settings(store, deps.publicKey));
	if (path === root) return await changeQuiet(request, store, deps);
	return path === subscriptionPath ? await changeSubscription(request, store, deps) : notFound();
}

async function ownerBrowser(request: Request, deps: ReadyPushDeps) {
	if (request.method !== 'GET' && !sameOrigin(request, deps.origin)) return false;
	const session = deps.sessions ? await deps.sessions.resolve(request) : null;
	return browserAccess(session, deps.ownerId).allowed;
}

async function changeQuiet(request: Request, store: PushOwner, deps: ReadyPushDeps) {
	if (request.method !== 'POST') return notFound();
	await saveQuiet(store, quietInput.parse(await body(request)).quiet);
	return json(await settings(store, deps.publicKey));
}

async function changeSubscription(request: Request, store: PushOwner, deps: ReadyPushDeps) {
	if (request.method === 'POST')
		await saveSubscription(store, subscriptionInput.parse(await body(request)), deps.now);
	else if (request.method === 'DELETE')
		await removeSubscription(store, removalInput.parse(await body(request)).endpoint);
	else return notFound();
	return json(await settings(store, deps.publicKey));
}

/** What the page shows. It never returns an address or a key. */
async function settings(store: PushOwner, publicKey: string) {
	const subscriptions = await listSubscriptions(store);
	return {
		available: true,
		publicKey,
		quiet: await readQuiet(store),
		browsers: subscriptions.map(({ id, delivered_at }) => ({ id, deliveredAt: delivered_at }))
	};
}

/** The Tracker hub reads where to deliver, then reports what was delivered or is gone. */
async function manageSender(request: Request, deps: PushDeps): Promise<Response> {
	if (!ready(deps)) return notFound();
	if (!(await verifiedSender(request, deps))) return json({ error: 'sender-required' }, 401);
	const store = { db: deps.db, actor: deps.ownerId };
	if (request.method === 'GET') {
		const subscriptions = await listSubscriptions(store);
		return json({
			quiet: await readQuiet(store),
			subscriptions: subscriptions.map(({ endpoint, p256dh, auth }) => ({
				endpoint,
				keys: { p256dh, auth }
			}))
		});
	}
	if (request.method !== 'POST') return notFound();
	await recordDelivery(store, reportInput.parse(await body(request)), deps.now);
	return json({ ok: true });
}
