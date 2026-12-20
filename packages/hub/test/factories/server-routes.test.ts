import { expect, test, vi } from 'vitest';
import {
	dispatchHubApiFactory,
	HUB_API_FACTORY_BINDINGS
} from '../../src/lib/factories/hubApiFactoryDispatch';
import * as gateway from '../../src/routes/api/[...path]/+server';
import * as sync from '../../src/routes/api/sync/v1/[...path]/+server';
import * as downloads from '../../src/routes/downloads/[asset]/+server';

const asset = 'Harness-mac-arm64.zip';
const url = new URL('https://hub.example/downloads/' + asset);

test('each route has one canonical server registration', () => {
	for (const [path, factory, methods] of [
		['/api/[...path]', 'GatewayServerFactory', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']],
		['/api/sync/v1/[...path]', 'SyncServerFactory', ['GET', 'POST', 'PUT']],
		['/downloads/[asset]', 'DownloadsServerFactory', ['GET', 'HEAD']]
	] as const) {
		expect(HUB_API_FACTORY_BINDINGS.filter((b) => b.routes.includes(path))).toEqual([
			{ factory, routes: [path], methods }
		]);
	}
});

test('old names and current route handlers retain gateway and sync denials', async () => {
	const unknown = { request: new Request('https://hub.example/api/unknown') };
	const chain = { request: new Request('https://hub.example/api/sync/v1/chain') };
	expect((await gateway.GET(unknown)).status).toBe(401);
	expect((await dispatchHubApiFactory('HubApiGatewayFactory', unknown)).status).toBe(401);
	expect((await sync.GET(chain)).status).toBe(404);
	expect((await dispatchHubApiFactory('AccountSyncFactory', chain)).status).toBe(404);
});

test('gateway returns retry guidance and refuses an unavailable limit store', async () => {
	const first = vi
		.fn()
		.mockResolvedValueOnce({ count: 11 })
		.mockRejectedValueOnce(new Error('offline'));
	const DB = { prepare: () => ({ bind: () => ({ first }) }) };
	const platform = { env: { DB, HARNESS_SESSION_SECRET: 'fixture' } } as unknown as App.Platform;
	const event = {
		request: new Request('https://hub.example/api/auth/challenge', { method: 'POST' }),
		platform
	};
	const limited = await gateway.POST(event);
	expect(limited.status).toBe(429);
	expect(limited.headers.get('retry-after')).toBe('60');
	expect((await gateway.POST(event)).status).toBe(503);
});

function fixture(method: string) {
	const get = vi.fn(async () => ({ size: 3, body: 'zip' }));
	const head = vi.fn(async () => ({ size: 3 }));
	const env = {
		DOWNLOADS: { get, head },
		HARNESS_MAC_DOWNLOAD_KEY: 'releases/mac-arm64/' + 'a'.repeat(40) + '/Harness.zip'
	};
	const event = {
		request: new Request(url, { method }),
		url,
		params: { asset },
		platform: { env } as unknown as App.Platform
	};
	return { event, get, head };
}

test('legacy download calls and current routes keep bytes separate from metadata', async () => {
	const { event, get, head } = fixture('HEAD');
	expect(await (await downloads.HEAD(event)).text()).toBe('');
	expect(
		await (await dispatchHubApiFactory('DownloadsFactory', event, 'download-head')).text()
	).toBe('');
	expect(head).toHaveBeenCalledTimes(2);
	expect(get).not.toHaveBeenCalled();
	expect(await (await downloads.GET(fixture('GET').event)).text()).toBe('zip');
});

test('invalid operations and mismatched methods never reach storage', async () => {
	const { event, get, head } = fixture('POST');
	expect((await dispatchHubApiFactory('DownloadsFactory', event)).status).toBe(404);
	expect((await downloads.GET(event)).status).toBe(404);
	expect((await downloads.HEAD(event)).status).toBe(404);
	expect(
		(
			await dispatchHubApiFactory(
				'DownloadsFactory',
				{ ...event, request: new Request(url) },
				'personal'
			)
		).status
	).toBe(404);
	expect(get).not.toHaveBeenCalled();
	expect(head).not.toHaveBeenCalled();
});
