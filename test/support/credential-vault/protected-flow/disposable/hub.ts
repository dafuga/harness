import { memoryAuthStore } from '../../../../../packages/hub/test/support/memoryAuthStore';
import { SessionRepository } from '../../../../../packages/hub/src/repositories/projects-sessions/SessionRepository';
import { authSecrets } from '../../../../../packages/hub/src/lib/verification-evidence/server/auth/authSecrets';
import { RequestSessionService } from '../../../../../packages/hub/src/lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import { relay } from '../../../../../packages/hub/src/routes/(accounts-access)/api/protected-browser/relay';

const hub = 'https://pf-jtyqcq-4657.danielfugere28.workers.dev';
const broker = 'https://pb-mac.novaylo.com';
const grants = 'https://pf-grants-jtyqcq.danielfugere28.workers.dev';
const cloud = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';

export default {
	async fetch(request: Request, env: Record<string, string> & { GRANTS: { fetch: typeof fetch } }) {
		const url = new URL(request.url);
		if (url.origin !== hub) return new Response(null, { status: 404 });
		const store = memoryAuthStore().sessions;
		const record = JSON.parse(env.TEST_SESSION_RECORD);
		await store.create(record);
		const sessions = new SessionRepository({
			store,
			now: Date.now,
			secrets: authSecrets(env.TEST_PEPPER)
		});
		const actor = await new RequestSessionService({ sessions, origin: hub }).resolve(request);
		if (actor?.kind !== 'native' || actor.actor.id !== 'google-110000000000000000001')
			return Response.json({ error: 'unauthorized' }, { status: 401 });
		if (url.pathname === '/api/auth/status' && request.method === 'GET')
			return Response.json({ actor: actor.actor }, { headers: { 'cache-control': 'no-store' } });
		if (request.method !== 'POST') return new Response(null, { status: 405 });
		return relay(request, actor, env, async (target, init) => {
			const value = new URL(target);
			if (value.origin === cloud && value.pathname.startsWith('/api/cloud-grants/'))
				return env.GRANTS.fetch(grants + value.pathname, init);
			if (value.origin !== broker || !value.pathname.startsWith('/v1/'))
				return new Response(null, { status: 404 });
			const headers = new Headers(init.headers);
			headers.set('X-Harness-Test', env.TEST_ROUTE_KEY);
			return fetch(broker + env.TEST_PREFIX + value.pathname, { ...init, headers });
		});
	}
};
