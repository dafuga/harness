import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

/** The one public Mac archive. Its name is fixed here; the request URL never builds a storage key. */
const ARCHIVE = 'Harness-mac-arm64.zip';
const PATH = `/downloads/${ARCHIVE}`;
/** Only the provisioner's immutable key shape reaches storage; anything else is refused first. */
const KEY_SHAPE = /^releases\/mac-arm64\/[0-9a-f]{40}\/Harness\.zip$/;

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
		'content-disposition': `attachment; filename="${ARCHIVE}"`,
		'content-length': String(size),
		'x-content-type-options': 'nosniff',
		'cache-control': 'no-store'
	});
}

function vettedKey(platform: App.Platform | undefined): string | undefined {
	const key = platform?.env?.HARNESS_MAC_DOWNLOAD_KEY;
	return key !== undefined && KEY_SHAPE.test(key) ? key : undefined;
}

function isVettedRequest(url: URL, asset: string | undefined): boolean {
	return asset === ARCHIVE && url.pathname === PATH && url.search === '';
}

function resolveDownloadTarget(event: HubApiFactoryEvent): {
	bucket: NonNullable<App.Platform['env']['DOWNLOADS']>;
	key: string;
} | null {
	const bucket = event.platform?.env?.DOWNLOADS;
	const key = vettedKey(event.platform);
	const url = event.url ?? new URL(event.request.url);
	const asset = event.params?.asset;
	if (!bucket || !key || !isVettedRequest(url, asset)) return null;
	return { bucket, key };
}

/** DownloadsServerFactory handler: streams ZIP archive bytes on GET or metadata headers only on HEAD. */
export async function serveDownloadAsset(
	event: HubApiFactoryEvent,
	expectedMethod?: 'GET' | 'HEAD'
): Promise<Response> {
	const mode = event.request.method;
	if (mode !== 'GET' && mode !== 'HEAD') return notFound();
	if (expectedMethod && mode !== expectedMethod) return notFound();
	const target = resolveDownloadTarget(event);
	if (!target) return notFound();
	if (mode === 'HEAD') {
		const object = await target.bucket.head(target.key);
		return object ? new Response(null, { headers: archiveHeaders(object.size) }) : notFound();
	}
	const object = await target.bucket.get(target.key);
	if (!object) return notFound();
	const body = object.body as unknown as BodyInit;
	return new Response(body, { headers: archiveHeaders(object.size) });
}
