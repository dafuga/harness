import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { hubHash } from '../../src/utils/development-tooling/hubJson';
import { NATIVE_TTL } from '../../src/repositories/projects-sessions/SessionRepository';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { agent, homeRequest, id, message, payload, plan, sheets } from '../support/hubHomeFixture';

async function publishedWithDoc(
	serve: (request: Request) => Promise<Response>,
	bearer: string,
	markdown: string
) {
	const document = { markdown };
	const docId = await hubHash(JSON.stringify(document));
	const openAsks = [
		{
			itemId: agent.itemId,
			agentId: agent.id,
			agentName: agent.name,
			title: agent.task,
			question: agent.question,
			since: agent.since,
			options: [
				{ label: 'Approve', effect: 'Continues', recommended: true },
				{ label: 'Hold', effect: 'Waits' }
			],
			attachments: [{ id: docId, kind: 'spec', title: 'spec.md', bytes: markdown.length }]
		}
	];
	const publish = await serve(
		homeRequest('PUT', { bearer }, '', { ...payload, plans: [plan], openAsks })
	);
	expect(publish.status).toBe(200);
	const upload = await serve(homeRequest('PUT', { bearer }, '/doc', { id: docId, document }));
	expect(upload.status).toBe(200);
	return { docId, document };
}

async function expectDenied(
	serve: (request: Request) => Promise<Response>,
	session: { bearer?: string },
	docPath: string
) {
	const home = await serve(homeRequest('GET', session));
	expect(home.status).toBe(200);
	expect(home.headers.get('cache-control')).toBe('private, no-store');
	expect(await home.json()).toEqual({ granted: false, snapshot: null });
	const paged = await serve(homeRequest('GET', session, '?page=plans'));
	expect(await paged.json()).toEqual({ granted: false, snapshot: null });
	expect((await serve(homeRequest('GET', session, docPath))).status).toBe(404);
}

test('owner native session reads cloud Home and attached documents without write access', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const phone = await fixture.issueNative(OWNER, 'projects', 'Phone A');
		const { docId, document } = await publishedWithDoc(serve, phone.credential, '# Synthetic spec');
		const docPath = `/doc?id=${docId}`;

		const home = await serve(homeRequest('GET', { bearer: phone.credential }));
		expect(home.status).toBe(200);
		expect(home.headers.get('cache-control')).toBe('private, no-store');
		expect(await home.json()).toMatchObject({
			granted: true,
			actorId: OWNER.id,
			snapshot: { plans: [plan] }
		});

		const paged = await serve(homeRequest('GET', { bearer: phone.credential }, '?page=plans'));
		expect(paged.status).toBe(200);
		expect(await paged.json()).toMatchObject({
			granted: true,
			page: 'plans',
			fields: ['plans', 'agents', 'liveOverview'],
			snapshot: { plans: [plan] }
		});

		const doc = await serve(homeRequest('GET', { bearer: phone.credential }, docPath));
		expect(doc.status).toBe(200);
		expect(doc.headers.get('cache-control')).toBe('private, no-store');
		expect(await doc.json()).toEqual(document);
		expect(
			(await serve(homeRequest('GET', { bearer: phone.credential }, docPath + '&x=1'))).status
		).toBe(400);

		const writes = [
			homeRequest('POST', { bearer: phone.credential }, '/chat', message),
			homeRequest('GET', { bearer: phone.credential }, `/chat?id=${id}`),
			homeRequest('POST', { bearer: phone.credential }, '/agents', { id: 'session-1' }),
			homeRequest('DELETE', { bearer: phone.credential }, '/agents', { id: 'session-1' }),
			homeRequest('GET', { bearer: phone.credential }, '?page=projects&resource=projectList'),
			homeRequest('GET', { bearer: phone.credential }, '?page=settings&operation=devices')
		];
		for (const request of writes) expect((await serve(request)).status).toBe(404);
	} finally {
		await close();
	}
});

test('other user, signed out, revoked session, and other device cannot read cloud Home or documents', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const activePhone = await fixture.issueNative(OWNER, 'projects', 'Active Phone');
		const revokedSession = await fixture.issueNative(OWNER, 'projects', 'Revoked Phone');
		const removedDevice = await fixture.issueNative(OWNER, 'projects', 'Other Device');
		const scopedDevice = await fixture.native(OWNER, 'project:synthetic');
		const otherUser = await fixture.native(OTHER);
		const { docId } = await publishedWithDoc(serve, activePhone.credential, '# Private spec');
		const docPath = `/doc?id=${docId}`;

		expect((await serve(homeRequest('GET', { bearer: revokedSession.credential }))).status).toBe(
			200
		);
		await fixture.revoke(revokedSession.record);
		await fixture.removeDevice(OWNER.id, removedDevice.record.device!.id);

		await expectDenied(serve, { bearer: otherUser }, docPath);
		await expectDenied(serve, {}, docPath);
		await expectDenied(serve, { bearer: revokedSession.credential }, docPath);
		await expectDenied(serve, { bearer: removedDevice.credential }, docPath);
		await expectDenied(serve, { bearer: scopedDevice }, docPath);

		const stillActive = await serve(homeRequest('GET', { bearer: activePhone.credential }));
		expect(await stillActive.json()).toMatchObject({ granted: true, actorId: OWNER.id });
		expect(
			(await serve(homeRequest('GET', { bearer: activePhone.credential }, docPath))).status
		).toBe(200);

		fixture.advance(NATIVE_TTL + 1);
		await expectDenied(serve, { bearer: activePhone.credential }, docPath);
	} finally {
		await close();
	}
});
