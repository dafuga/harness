import { Response as LocalResponse } from 'miniflare';
import { expect, test } from 'vitest';
import { generateWebPushKeys } from '../../../src/services/projects-sessions/tracker-web-push-service/webPushTokens';
import { verifiedClaims, webPushBrowser } from '../../../test/support/webPushBrowser';
import { fixture, noon } from './support/jobWorker';

test('MOCK production sends encrypted Web Push and drains CoS once after selection', async () => {
	const browser = webPushBrowser('https://web.push.apple.com/mock');
	const hubOrigin = 'https://sender.invalid';
	const keys = generateWebPushKeys();
	const audiences: string[] = [];
	const events: string[] = [];
	const pushes: unknown[] = [];
	const reports: unknown[] = [];
	const { mf, call, enable, receipts } = await fixture('live', {
		config: JSON.stringify({ version: 1, hubOrigin, ...keys }),
		async handler(request) {
			if (new URL(request.url).hostname !== 'chief.invalid') {
				const signed = request.headers
					.get('authorization')
					?.replace(/^(Bearer |vapid t=)/, '')
					.split(',')[0];
				if (!signed) throw new Error('Missing signature');
				audiences.push(verifiedClaims(signed, keys.publicKey).claims.aud);
			}
			if (request.url === hubOrigin + '/api/push/sender') {
				if (request.method === 'POST') reports.push(await request.json());
				return LocalResponse.json({
					quiet: { enabled: false, start: '22:00', end: '08:00' },
					subscriptions: [browser.target]
				});
			}
			if (request.url === browser.target.endpoint)
				pushes.push(browser.open(Buffer.from(await request.arrayBuffer())));
			else if (request.url === 'https://chief.invalid/events')
				events.push(((await request.json()) as { event: string }).event);
			else return new LocalResponse(null, { status: 403 });
			return new LocalResponse(null, { status: 204 });
		}
	});
	try {
		const ops = syntheticOps();
		expect((await call('/sync/push', { node: 'primary', ops })).status).toBe(200);
		const worker = await mf.getWorker();
		await worker.scheduled();
		expect([...events, ...pushes, ...reports]).toEqual([]);
		for (const job of ['chief', 'reminders', 'web-push', 'recurring']) await enable(job);
		for (let i = 0; i < 2; i++) expect(await worker.scheduled()).toMatchObject({ outcome: 'ok' });
		expect((await call('/sync/chief/tick', { force_digest: true })).status).toBe(200);
		expect(events.sort()).toEqual(['digest', 'needs_daniel', 'recurring', 'reminder']);
		expect(pushes).toEqual([{ title: 'Mock 1', body: 'Synthetic?', needs: 'fake1' }]);
		expect(reports).toEqual([{ delivered: [browser.target.endpoint], gone: [] }]);
		expect(audiences).toEqual([hubOrigin, new URL(browser.target.endpoint).origin, hubOrigin]);
		expect(receipts).toEqual([]);
	} finally {
		await mf.dispose();
	}
});

function syntheticOps() {
	const due = new Date(noon - 60000).toISOString();
	return [
		{ kind: 'reminder', remind_at: due },
		{ question: 'Synthetic?', needs_daniel: 1 },
		{ every: '@hourly', every_tz: 'UTC', due }
	].map((fields, i) => {
		const hlc = '001700000000000-00000' + i + '-primary';
		return {
			hlc,
			op_id: hlc,
			node: 'primary',
			item_id: 'fake' + i,
			fields: { title: 'Mock ' + i, status: 'open', ...fields }
		};
	});
}
