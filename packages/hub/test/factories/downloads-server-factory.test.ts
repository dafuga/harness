import { expect, test, vi } from 'vitest';
import {
	checkReleasedFile,
	DOWNLOAD_ARCHIVE,
	DOWNLOAD_PATH,
	serveDownloadAsset
} from '../../src/lib/factories/DownloadsServerFactory';

const KEY = `releases/mac-arm64/${'a'.repeat(40)}/Harness.zip`;
const released = {
	fileName: DOWNLOAD_ARCHIVE,
	pathname: DOWNLOAD_PATH,
	search: '',
	method: 'GET',
	releaseKey: KEY
};

test('only the released file name, path, method and key shape pass', () => {
	for (const method of ['GET', 'HEAD'] as const)
		expect(checkReleasedFile({ ...released, method, expectedMethod: method })).toEqual({
			method,
			key: KEY
		});
	for (const patch of [
		{ method: 'POST' },
		{ method: 'HEAD', expectedMethod: 'GET' as const },
		{ fileName: 'other.zip' },
		{ fileName: '../Harness.zip' },
		{ fileName: undefined },
		{ pathname: `${DOWNLOAD_PATH}/` },
		{ search: '?download=1' },
		{ releaseKey: 'releases/windows/' + 'a'.repeat(40) + '/Harness.zip' },
		{ releaseKey: undefined }
	])
		expect(checkReleasedFile({ ...released, ...patch })).toBeUndefined();
});

test('a stored file with another name or no real size is not handed out', async () => {
	const url = new URL(`https://hub.example${DOWNLOAD_PATH}`);
	for (const object of [
		{ key: 'releases/other.zip', size: 3, body: 'zip' },
		{ key: KEY, size: -1, body: 'zip' },
		{ key: KEY, size: 1.5, body: 'zip' },
		null
	]) {
		const bucket = { get: async () => object, head: async () => object };
		const response = await serveDownloadAsset({
			request: new Request(url),
			url,
			params: { asset: DOWNLOAD_ARCHIVE },
			platform: {
				env: { DOWNLOADS: bucket, HARNESS_MAC_DOWNLOAD_KEY: KEY }
			} as unknown as App.Platform
		});
		expect(response.status).toBe(404);
		expect(await response.text()).toBe('Not found');
	}
});

test('serveDownloadAsset connects DownloadsServerFactory to storage for GET and HEAD', async () => {
	const get = vi.fn(async () => ({ size: 3, body: 'zip' }));
	const head = vi.fn(async () => ({ size: 3 }));
	const platform = {
		env: { DOWNLOADS: { get, head }, HARNESS_MAC_DOWNLOAD_KEY: KEY }
	} as unknown as App.Platform;
	const url = new URL(`https://hub.example${DOWNLOAD_PATH}`);
	const headRes = await serveDownloadAsset(
		{
			request: new Request(url, { method: 'HEAD' }),
			url,
			params: { asset: DOWNLOAD_ARCHIVE },
			platform
		},
		'HEAD'
	);
	expect(headRes.status).toBe(200);
	expect(await headRes.text()).toBe('');
	expect(head).toHaveBeenCalledWith(KEY);
	expect(get).not.toHaveBeenCalled();

	const badRes = await serveDownloadAsset(
		{
			request: new Request(`https://hub.example${DOWNLOAD_PATH}?key=evil`, { method: 'GET' }),
			url: new URL(`https://hub.example${DOWNLOAD_PATH}?key=evil`),
			params: { asset: DOWNLOAD_ARCHIVE },
			platform
		},
		'GET'
	);
	expect(badRes.status).toBe(404);
	expect(badRes.headers.get('cache-control')).toBe('no-store');
	expect(get).not.toHaveBeenCalled();
});

test('serveDownloadAsset rejects empty GET body as 404 and storage errors as opaque 503', async () => {
	const head = vi.fn(async () => ({ size: 3 }));
	const url = new URL(`https://hub.example${DOWNLOAD_PATH}`);
	const emptyBody = vi.fn(async () => ({ size: 3, body: null }));
	const emptyRes = await serveDownloadAsset(
		{
			request: new Request(url, { method: 'GET' }),
			url,
			params: { asset: DOWNLOAD_ARCHIVE },
			platform: {
				env: { DOWNLOADS: { get: emptyBody, head }, HARNESS_MAC_DOWNLOAD_KEY: KEY }
			} as unknown as App.Platform
		},
		'GET'
	);
	expect(emptyRes.status).toBe(404);
	expect(emptyRes.headers.get('cache-control')).toBe('no-store');

	const failingGet = vi.fn(async () => {
		throw new Error(`boom ${KEY}`);
	});
	const errRes = await serveDownloadAsset(
		{
			request: new Request(url, { method: 'GET' }),
			url,
			params: { asset: DOWNLOAD_ARCHIVE },
			platform: {
				env: { DOWNLOADS: { get: failingGet, head }, HARNESS_MAC_DOWNLOAD_KEY: KEY }
			} as unknown as App.Platform
		},
		'GET'
	);
	expect(errRes.status).toBe(503);
	expect(errRes.headers.get('cache-control')).toBe('no-store');
	expect(errRes.headers.get('x-content-type-options')).toBe('nosniff');
	expect(await errRes.text()).not.toContain(KEY);
});
