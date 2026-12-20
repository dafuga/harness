import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
	featureDeliveryApi,
	featureDeliverySource
} from '../../../../src/core/projects-sessions/featureDelivery';
import type {
	FeatureDelivery,
	FeatureDeliveryPage
} from '../../../../src/core/projects-sessions/featureDelivery.types';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import { createD1AuthStore } from '../../src/lib/verification-evidence/server/auth/auth';
import { authSecrets } from '../../src/lib/verification-evidence/server/auth/authSecrets';
import { SessionRepository } from '../../src/repositories/projects-sessions/SessionRepository';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN, SECRET } from '../support/authFixture';
import { deliveryBucket } from '../support/deliveryBucket';
import { sheets } from '../support/hubHomeFixture';
import { memoryBucket, OTHER, OWNER, snapshot } from '../support/trackerOverviewFixture';

const authSql = ['0001-auth-ephemeral-state.sql', '0006-account-devices.sql']
	.map((file) => readFileSync(new URL(`../../db/migrations/${file}`, import.meta.url), 'utf8'))
	.join('\n');

const jsonHeaders = { 'content-type': 'application/json' };
const delivery: FeatureDelivery = {
	id: 'roundtrip01',
	title: 'Tasks roundtrip',
	project: 'harness',
	at: '2026-12-20T09:00:00.000Z',
	stage: 'live',
	sha256: 'b'.repeat(64),
	durationSeconds: 24
};

function authRequest(
	url: string,
	init: RequestInit & { cookie?: string; bearer?: string } = {}
): Request {
	const { cookie, bearer, ...rest } = init;
	const headers = new Headers(rest.headers);
	if (cookie) {
		headers.set('cookie', `${SESSION_COOKIE}=${cookie}`);
		headers.set('origin', ORIGIN);
	}
	if (bearer) headers.set('authorization', `Bearer ${bearer}`);
	return new Request(url, { ...rest, headers });
}

async function serverFixture() {
	const { db, close } = await sheets(authSql);
	const evidence = deliveryBucket();
	const repository = new SessionRepository({
		store: createD1AuthStore(db).sessions,
		secrets: authSecrets(SECRET),
		now: () => Date.now()
	});
	const env = {
		DB: db,
		CACHE: memoryBucket(),
		EVIDENCE: evidence.r2,
		HARNESS_GOOGLE_CLIENT_ID: 'fixture-client.apps.googleusercontent.com',
		HARNESS_SESSION_SECRET: SECRET,
		HARNESS_ENVIRONMENT: 'local',
		HARNESS_PUBLIC_ORIGIN: ORIGIN,
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: OWNER.id
	};
	const issue = async (kind: 'browser' | 'native', actor = OWNER) =>
		(await repository.issue({ kind, actor, resource: 'projects', parentHash: null })).credential;
	const send = (
		op: 'default' | 'personal' | 'deliveries',
		url: string,
		init: RequestInit & { cookie?: string; bearer?: string } = {},
		extra: Record<string, unknown> = {}
	) =>
		dispatchHubApiFactory(
			'TasksServerFactory',
			{
				request: authRequest(url, init),
				platform: { env: { ...env, ...extra } } as unknown as App.Platform
			},
			op
		);
	return {
		evidence,
		close,
		send,
		ownerCookie: await issue('browser', OWNER),
		ownerBearer: await issue('native', OWNER),
		otherCookie: await issue('browser', OTHER),
		otherBearer: await issue('native', OTHER)
	};
}

async function checkOverviewAndPersonal(f: Awaited<ReturnType<typeof serverFixture>>) {
	const overviewUrl = ORIGIN + '/api/tracker-overview';
	const body = snapshot(true);
	const put = (auth: { cookie?: string; bearer?: string }) =>
		f.send('default', overviewUrl, {
			method: 'PUT',
			...auth,
			headers: jsonHeaders,
			body: JSON.stringify(body)
		});
	expect((await put({ cookie: f.ownerCookie })).status).toBe(403);
	expect((await put({ bearer: f.ownerBearer })).status).toBe(204);
	const readOverview = await f.send('default', overviewUrl, { cookie: f.ownerCookie });
	expect(readOverview.status).toBe(200);
	expect(readOverview.headers.get('cache-control')).toBe('private, no-store');
	expect(await readOverview.json()).toEqual(body);
	expect((await f.send('default', overviewUrl, { bearer: f.otherBearer })).status).toBe(403);

	const prod = { HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' };
	const personalUrl = ORIGIN + '/api/hub-personal';
	const livePersonal = await f.send('personal', personalUrl, { cookie: f.ownerCookie }, prod);
	expect(livePersonal.status).toBe(200);
	expect(livePersonal.headers.get('cache-control')).toBe('private, no-store');
	expect(await livePersonal.json()).toMatchObject({ mock: false, agents: [], replyTasks: [] });
	const writePersonal = await f.send(
		'personal',
		personalUrl,
		{
			method: 'POST',
			cookie: f.ownerCookie,
			headers: jsonHeaders,
			body: JSON.stringify({ action: 'set-scope', scope: 'personal' })
		},
		prod
	);
	expect(writePersonal.status).toBe(503);
	expect((await f.send('personal', personalUrl, { cookie: f.otherCookie })).status).toBe(403);
}

async function checkDeliveries(f: Awaited<ReturnType<typeof serverFixture>>) {
	const other = { ...delivery, id: 'otherproj01', project: 'other' };
	for (const [item, bytes] of [
		[delivery, '0123456789'],
		[other, 'abcdefghij']
	] as const) {
		await f.evidence.publish(item);
		await f.evidence.storeVideo(item, Buffer.from(bytes));
	}
	const feedUrl = ORIGIN + featureDeliveryApi + '?project=harness';
	const feedRes = await f.send('deliveries', feedUrl, { cookie: f.ownerCookie });
	expect(feedRes.status).toBe(200);
	expect(feedRes.headers.get('cache-control')).toBe('private, no-store');
	expect(((await feedRes.json()) as FeatureDeliveryPage).deliveries).toEqual([delivery]);
	const mediaUrl = ORIGIN + featureDeliverySource(delivery);
	const headRes = await f.send('deliveries', mediaUrl, { method: 'HEAD', cookie: f.ownerCookie });
	expect(headRes.status).toBe(200);
	expect(headRes.headers.get('content-type')).toBe('video/webm');
	const partRes = await f.send('deliveries', mediaUrl, {
		cookie: f.ownerCookie,
		headers: { range: 'bytes=2-5' }
	});
	expect(partRes.status).toBe(206);
	expect(await partRes.text()).toBe('2345');
	expect((await f.send('deliveries', feedUrl, { cookie: f.otherCookie })).status).toBe(403);
	expect(
		(await f.send('deliveries', feedUrl, { method: 'POST', cookie: f.ownerCookie })).status
	).toBe(405);
}

test('dispatches overview, personal and deliveries with owner isolation and private headers', async () => {
	const f = await serverFixture();
	try {
		await checkOverviewAndPersonal(f);
		await checkDeliveries(f);
	} finally {
		await f.close();
	}
}, 30000);
