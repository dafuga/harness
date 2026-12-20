import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';
import type { DownloadIntent } from './DownloadsServerFactory.types';
import {
	DOWNLOAD_ARCHIVE,
	PUBLIC_DOWNLOAD_SCOPE,
	resolveDownload,
	verifyDownloadReceipt
} from './DownloadsServerFactory';

/** One opaque body for every refusal: it names no key, prefix, binding or archive. */
function notFound(): Response {
	return new Response('Not found', {
		status: 404,
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		}
	});
}

/** Archive metadata. No caching, so a rollback cannot leave the old route in a cache. */
function archiveHeaders(size: number): Headers {
	return new Headers({
		'content-type': 'application/zip',
		'content-disposition': `attachment; filename="${DOWNLOAD_ARCHIVE}"`,
		'content-length': String(size),
		'x-content-type-options': 'nosniff',
		'cache-control': 'no-store'
	});
}

function unavailable(): Response {
	return new Response('Unavailable', {
		status: 503,
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		}
	});
}

function confirmObjectReceipt(intent: DownloadIntent, size: number): number | null {
	const verified = verifyDownloadReceipt(intent, {
		trusted: true,
		correlationId: intent.correlationId,
		asset: intent.asset,
		method: intent.method,
		key: intent.key,
		found: true,
		size
	});
	return verified.ok ? verified.value.size : null;
}

async function fetchDownload(
	bucket: NonNullable<App.Platform['env']['DOWNLOADS']>,
	intent: DownloadIntent
): Promise<Response> {
	try {
		if (intent.method === 'HEAD') {
			const object = await bucket.head(intent.key);
			if (!object) return notFound();
			const size = confirmObjectReceipt(intent, object.size);
			return size === null ? notFound() : new Response(null, { headers: archiveHeaders(size) });
		}
		const object = await bucket.get(intent.key);
		if (!object || object.body === null || object.body === undefined) return notFound();
		const size = confirmObjectReceipt(intent, object.size);
		if (size === null) return notFound();
		return new Response(object.body as unknown as BodyInit, { headers: archiveHeaders(size) });
	} catch {
		return unavailable();
	}
}

/** DownloadsServerFactory handler: streams ZIP archive bytes on GET or metadata headers only on HEAD. */
export async function serveDownloadAsset(
	event: HubApiFactoryEvent,
	expectedMethod?: 'GET' | 'HEAD'
): Promise<Response> {
	const url = event.url ?? new URL(event.request.url);
	const resolved = resolveDownload({
		actor: 'public',
		authorizedScope: PUBLIC_DOWNLOAD_SCOPE,
		fileName: event.params?.asset,
		pathname: url.pathname,
		search: url.search,
		method: event.request.method,
		expectedMethod,
		correlationId: crypto.randomUUID(),
		releaseKey: event.platform?.env?.HARNESS_MAC_DOWNLOAD_KEY
	});
	const bucket = event.platform?.env?.DOWNLOADS;
	return !resolved.ok || !bucket ? notFound() : fetchDownload(bucket, resolved.value);
}
