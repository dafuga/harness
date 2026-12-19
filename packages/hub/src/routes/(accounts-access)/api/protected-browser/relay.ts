import type { ZodType } from 'zod';
import { SecureBrowserServerFactory } from '../../../../lib/factories/SecureBrowserServerFactory';
import { readSyncJson } from '../../../api/sync/syncHttp';
import { importPKCS8, SignJWT } from 'jose';
import type { SessionRecord } from '../../../../models/accounts-access/HubAuthStore.types';
import { readOverviewText } from '../../../api/tracker-overview/trackerOverviewBody';

const origin = 'https://pb-mac.novaylo.com';
const routes = new Set([
	'/v1/device/bind',
	'/v1/device/challenge',
	'/v1/device/requests',
	'/v1/device/decision',
	'/v1/device/imports',
	'/v1/private-browser/challenge',
	'/v1/private-browser/offer',
	'/v1/private-browser/submit',
	'/v1/private-browser/viewer-grant'
]);
const cloud = '/api/cloud-grants/';
const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' };
export function failure(status: number) {
	return Response.json({ error: 'unavailable' }, { status, headers });
}

async function assertion(body: string, actor: SessionRecord['actor'], key: unknown) {
	const { nonce } = JSON.parse(body);
	const subject = /^google-([0-9]{10,32})$/u.exec(actor.id)?.[1];
	if (
		!subject ||
		!actor.emailVerified ||
		typeof key !== 'string' ||
		typeof nonce !== 'string' ||
		!/^[\w-]{43}$/u.test(nonce)
	)
		return failure(403);
	const token = await new SignJWT({ nonce, email: actor.email, email_verified: true })
		.setProtectedHeader({ alg: 'ES256' })
		.setIssuer('harness-phone-v1')
		.setAudience(origin)
		.setSubject(subject)
		.setIssuedAt()
		.setExpirationTime('60s')
		.sign(await importPKCS8(key, 'ES256'));
	return Response.json({ id_token: token }, { headers });
}

export async function relay(
	request: Request,
	session: SessionRecord | null,
	settings: Record<string, unknown>,
	send: (url: string, init: RequestInit) => Promise<Response>
) {
	if (!session) return failure(401);
	const policy = SecureBrowserServerFactory(
		session,
		settings.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID
	);
	if (!policy) return failure(403);
	if (request.method !== 'POST') return failure(400);
	const url = new URL(request.url);
	const path = String(url.searchParams.get('path'));
	if (url.pathname !== '/api/protected-browser' || url.searchParams.size !== 1) return failure(400);
	const body = await readOverviewText(request, 512 * 1024);
	if (!policy.permits(path, body)) return failure(403);
	if (path === 'assert') return assertion(body, session.actor, settings.BROWSER_SIGNING_KEY);
	const forward = destination(path, settings);
	if (forward instanceof Response) return forward;
	const { target, outgoing } = forward;
	const reply = await send(target + path, {
		method: 'POST',
		headers: outgoing,
		body,
		redirect: 'manual',
		signal: AbortSignal.timeout(8000)
	});
	return confirm(reply, policy.receipt(path), session.expiresAt);
}

async function confirm(reply: Response, schema: ZodType | undefined, expiresAt: number) {
	if (expiresAt <= Date.now()) return failure(403);
	const response = result(reply);
	if (!response.ok) return response;

	if (!schema) return response;
	const value = await readSyncJson(response, 512 * 1024);
	if (expiresAt <= Date.now()) return failure(403);
	const parsed = schema.safeParse(value);
	return parsed.success ? Response.json(parsed.data, { headers }) : failure(502);
}
function result(reply: Response) {
	if (reply.status !== 200)
		return failure([400, 401, 403, 404, 409, 410, 429].includes(reply.status) ? reply.status : 502);
	if (reply.headers.get('content-type')?.split(';')[0] !== 'application/json') return failure(502);
	return new Response(reply.body, { headers });
}

function destination(path: string, settings: Record<string, unknown>) {
	const outgoing = new Headers({ 'Content-Type': 'application/json', Accept: 'application/json' });
	let target = origin;
	if (routes.has(path)) {
		const id = settings.BROWSER_ACCESS_ID,
			secret = settings.BROWSER_ACCESS_SECRET;
		if (typeof id !== 'string' || !id || typeof secret !== 'string' || !secret) return failure(503);
		outgoing.set('CF-Access-Client-Id', id);
		outgoing.set('CF-Access-Client-Secret', secret);
	} else if (['list', 'approve', 'deny', 'revoke'].some((action) => path === cloud + action)) {
		if (settings.BROWSER_CLOUD_TEST !== 'enabled') return failure(503);
		target = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';
	} else return failure(404);
	return { target, outgoing };
}
