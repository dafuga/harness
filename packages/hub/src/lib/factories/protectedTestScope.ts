import { base64url, importPKCS8, SignJWT } from 'jose';
import type { D1Database } from '@cloudflare/workers-types';
import { failure, relay } from '../../routes/(accounts-access)/api/protected-browser/relay';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { testActor, testSession } from './protectedTestSession';

const broker = 'https://pb-mac.novaylo.com';
const duet = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';
const controls = new Set(['open', 'frame', 'takeover', 'navigate', 'input', 'lock']);

async function forward(run: string, path: string, body: string, key: string) {
	const digest = base64url.encode(
		new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))
	);
	const signature = await new SignJWT({ path, digest })
		.setProtectedHeader({ alg: 'ES256' })
		.setIssuer('harness-profile-test')
		.setAudience(run)
		.setIssuedAt()
		.setExpirationTime('20s')
		.setJti(crypto.randomUUID())
		.sign(await importPKCS8(key, 'ES256'));
	return fetch(broker + '/pf-' + run + path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'X-Harness-Test': signature },
		body,
		redirect: 'manual',
		signal: AbortSignal.timeout(15000)
	});
}

function configuration(request: Request, settings: Record<string, unknown>) {
	const url = new URL(request.url);
	const match = /^test\/([a-f0-9]{32})\/(.+)$/.exec(String(url.searchParams.get('path')));
	const key = settings.BROWSER_SIGNING_KEY;
	if (
		!match ||
		url.origin !== 'https://dafuga-harness.pages.dev' ||
		url.pathname !== '/api/protected-browser' ||
		request.method !== 'POST' ||
		url.searchParams.size !== 1
	)
		return null;
	if (
		typeof settings.HARNESS_SESSION_SECRET !== 'string' ||
		!settings.DB ||
		typeof key !== 'string' ||
		settings.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID === testActor.id
	)
		return null;
	return {
		url,
		match,
		key,
		db: settings.DB as D1Database,
		secret: settings.HARNESS_SESSION_SECRET
	};
}
export async function protectedTestScope(request: Request, settings: Record<string, unknown>) {
	const config = configuration(request, settings);
	if (!config) return failure(403);
	const { url, match, key } = config;
	const run = match[1]!,
		path = match[2]!;
	const session = await testSession(config, run, request, path === 'login');
	if (session instanceof Response) return session;
	const body = await readOverviewText(request, 512 * 1024);
	if (controls.has(path)) {
		const result = await forward(run, '/control/' + path, body, key);
		if (
			result.status !== 200 ||
			!result.headers.get('content-type')?.startsWith('application/json')
		)
			return failure(502);
		return new Response(result.body, {
			headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
		});
	}
	url.searchParams.set('path', path);
	const input = new Request(url, {
		method: 'POST',
		body,
		headers: { 'Content-Type': 'application/json' }
	});
	// Separate authorization realm. No personal credentials or device endpoints may be selected here.
	const scope = {
		BROWSER_SIGNING_KEY: key,
		BROWSER_ACCESS_ID: 'isolated',
		BROWSER_ACCESS_SECRET: 'isolated',
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: testActor.id,
		BROWSER_CLOUD_TEST: 'enabled'
	};
	return relay(input, session, scope, async (target, init) => {
		if (target === broker + path && path.startsWith('/v1/')) return forward(run, path, body, key);
		if (target !== duet + path || !path.startsWith('/api/cloud-grants/')) return failure(403);
		const headers = new Headers(init.headers);
		headers.set('X-Harness-Profile-Test', run);
		return fetch(target, { ...init, headers });
	});
}
