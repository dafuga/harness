import { expect, test, vi } from 'vitest';
import {
	DOWNLOAD_ARCHIVE,
	DOWNLOAD_PATH,
	PUBLIC_DOWNLOAD_SCOPE,
	resolveDownload,
	verifyDownloadReceipt
} from '../../src/lib/factories/DownloadsServerFactory';
import { serveDownloadAsset } from '../../src/lib/factories/serveDownloadAsset';

const KEY = `releases/mac-arm64/${'a'.repeat(40)}/Harness.zip`;
const baseInput = {
	actor: 'public',
	authorizedScope: PUBLIC_DOWNLOAD_SCOPE,
	fileName: DOWNLOAD_ARCHIVE,
	pathname: DOWNLOAD_PATH,
	search: '',
	method: 'GET',
	correlationId: 'corr-dl-1',
	releaseKey: KEY
};

test('emits scoped typed intents for both GET and HEAD on the released archive', () => {
	for (const method of ['GET', 'HEAD'] as const) {
		const res = resolveDownload({ ...baseInput, method, expectedMethod: method });
		expect(res).toEqual({
			ok: true,
			state: 'intent-emitted',
			value: {
				kind: 'download-intent',
				method,
				route: '/downloads/[asset]',
				path: DOWNLOAD_PATH,
				asset: DOWNLOAD_ARCHIVE,
				key: KEY,
				authorizedScope: PUBLIC_DOWNLOAD_SCOPE,
				correlationId: 'corr-dl-1'
			}
		});
	}
});

test('refuses unauthorized actors, scopes, unsupported methods, and traversal paths', () => {
	expect(resolveDownload({ ...baseInput, actor: 'denied-user' })).toMatchObject({
		ok: false,
		state: 'denied',
		code: 'FORBIDDEN'
	});
	expect(
		resolveDownload({ ...baseInput, authorizedScope: 'admin-only:no-download' })
	).toMatchObject({ ok: false, state: 'denied', code: 'FORBIDDEN' });
	expect(resolveDownload({ ...baseInput, method: 'POST' })).toMatchObject({
		ok: false,
		state: 'denied',
		code: 'FORBIDDEN'
	});
	expect(resolveDownload({ ...baseInput, method: 'HEAD', expectedMethod: 'GET' })).toMatchObject({
		ok: false,
		state: 'denied',
		code: 'FORBIDDEN'
	});
	for (const bad of ['../Harness.zip', 'dir/Harness.zip', 'a%2fb.zip', '.hidden']) {
		expect(resolveDownload({ ...baseInput, fileName: bad })).toMatchObject({
			ok: false,
			state: 'denied',
			code: 'FORBIDDEN'
		});
	}
	expect(resolveDownload({ ...baseInput, correlationId: '  ' })).toMatchObject({
		ok: false,
		state: 'denied',
		code: 'MISSING_OR_MISMATCHED_HOST_RECEIPT'
	});
});

test('refuses unknown names, queries, trailing slashes, and invalid storage keys as NOT_FOUND', () => {
	for (const patch of [
		{ fileName: 'other.zip', pathname: '/downloads/other.zip' },
		{ fileName: 'harness-mac-arm64.zip', pathname: '/downloads/harness-mac-arm64.zip' },
		{ pathname: `${DOWNLOAD_PATH}/` },
		{ search: '?download=1' },
		{ releaseKey: 'releases/windows/' + 'a'.repeat(40) + '/Harness.zip' },
		{ releaseKey: undefined }
	]) {
		expect(resolveDownload({ ...baseInput, ...patch })).toMatchObject({
			ok: false,
			state: 'not-found',
			code: 'NOT_FOUND'
		});
	}
});

test('requires a matching trusted host receipt and never exposes the storage key', () => {
	const resolved = resolveDownload({ ...baseInput, method: 'HEAD' });
	expect(resolved.ok).toBe(true);
	if (!resolved.ok) return;
	const intent = resolved.value;
	const okReceipt = {
		trusted: true,
		correlationId: intent.correlationId,
		asset: intent.asset,
		method: intent.method,
		key: intent.key,
		found: true,
		size: 128
	};
	for (const bad of [
		null,
		{ ...okReceipt, trusted: false },
		{ ...okReceipt, correlationId: 'other' },
		{ ...okReceipt, method: 'GET' as const },
		{ ...okReceipt, key: 'other' },
		{ ...okReceipt, size: -1 }
	]) {
		expect(verifyDownloadReceipt(intent, bad)).toMatchObject({
			ok: false,
			code: 'MISSING_OR_MISMATCHED_HOST_RECEIPT'
		});
	}
	expect(verifyDownloadReceipt(intent, { ...okReceipt, found: false })).toMatchObject({
		ok: false,
		state: 'not-found',
		code: 'NOT_FOUND'
	});
	const completed = verifyDownloadReceipt(intent, okReceipt);
	expect(completed).toEqual({
		ok: true,
		state: 'completed',
		value: {
			fileName: DOWNLOAD_ARCHIVE,
			asset: DOWNLOAD_ARCHIVE,
			method: 'HEAD',
			correlationId: 'corr-dl-1',
			size: 128
		}
	});
	expect(JSON.stringify(completed)).not.toContain(KEY);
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
