import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { generateWebPushKeys } from '../../../../src/services/projects-sessions/tracker-web-push-service/webPushTokens';
import type { HubApiFactoryHandler } from '../../src/lib/factories/hubApiFactoryDispatch.types';
import * as settings from '../../src/routes/api/push/+server';
import * as senderRoutes from '../../src/routes/api/push/sender/+server';
import * as subscriptions from '../../src/routes/api/push/subscription/+server';
import * as overview from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN } from './authFixture';
import { sheets } from './hubHomeFixture';
import { NOW, overviewFixture } from './trackerOverviewFixture';

export const mac = 'https://fcm.googleapis.com/fcm/send/synthetic-mac';

const migration = readFileSync(
	new URL('../../db/migrations/0009-web-push.sql', import.meta.url),
	'utf8'
);

const routes: Record<string, HubApiFactoryHandler> = {
	'GET /api/push': settings.GET,
	'POST /api/push': settings.POST,
	'POST /api/push/subscription': subscriptions.POST,
	'DELETE /api/push/subscription': subscriptions.DELETE,
	'GET /api/push/sender': senderRoutes.GET,
	'POST /api/push/sender': senderRoutes.POST
};

/** Exercise the route exports with local D1, fixture sessions and synthetic sender keys. */
export async function pushHub() {
	const { db, close } = await sheets(migration);
	const sessions = overviewFixture();
	const keys = generateWebPushKeys();
	const config = { version: 1 as const, hubOrigin: ORIGIN, ...keys };
	let now = NOW;
	const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
	const resolver = vi
		.spyOn(overview, 'overviewSessions')
		.mockReturnValue(sessions.homeDeps().sessions);
	const serve = (request: Request, publicKey: string | null = keys.publicKey) => {
		const route = routes[request.method + ' ' + new URL(request.url).pathname];
		const env = {
			DB: db,
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: sessions.owner,
			HARNESS_PUSH_PUBLIC_KEY: publicKey ?? undefined,
			HARNESS_PUBLIC_ORIGIN: ORIGIN
		};
		return route({ request, platform: { env } as App.Platform });
	};
	return {
		db,
		close() {
			clock.mockRestore();
			resolver.mockRestore();
			return close();
		},
		sessions,
		keys,
		config,
		serve,
		...pushRequests(),
		clock: () => now,
		advance(ms: number) {
			now += ms;
		}
	};
}

function pushRequests() {
	/** A browser's own request: `origin` stands in for another site's page when it differs. */
	const browser = (
		method: string,
		path: string,
		cookie: string,
		{ body, origin = ORIGIN }: { body?: unknown; origin?: string } = {}
	) =>
		new Request(`${ORIGIN}/api/push${path}`, {
			method,
			headers: {
				cookie: `${SESSION_COOKIE}=${cookie}`,
				origin,
				'content-type': 'application/json'
			},
			body: body === undefined ? null : JSON.stringify(body)
		});
	const sender = (authorization: string, method = 'GET', body?: unknown) =>
		new Request(`${ORIGIN}/api/push/sender`, {
			method,
			headers: { authorization, 'content-type': 'application/json' },
			body: body === undefined ? null : JSON.stringify(body)
		});
	return { browser, sender };
}
