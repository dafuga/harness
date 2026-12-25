import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';
import type {
	DownloadRequestInput,
	ReleasedFile,
	StoredFile
} from './DownloadsServerFactory.types';

/** The one public Mac archive. Its name is fixed here; the request URL never builds a storage key. */
export const DOWNLOAD_ARCHIVE = 'Harness-mac-arm64.zip';
export const DOWNLOAD_PATH = `/downloads/${DOWNLOAD_ARCHIVE}`;
/** Only the provisioner's immutable key shape reaches storage; anything else is refused first. */
export const DOWNLOAD_KEY_SHAPE = /^releases\/mac-arm64\/[0-9a-f]{40}\/Harness\.zip$/;

// 1. Who may ask.
const mayDownload = checkAccess({ who: 'public', why: 'anyone may download the released Mac app' });
// 4. The stored file must be the one asked for, with a real size.
const confirm = confirmReceipt({ outcomes: ['stored'] });

/** 2. check-released-file: the storage key, or undefined for anything but the released file. */
export function checkReleasedFile(input: DownloadRequestInput): ReleasedFile | undefined {
	const { method, expectedMethod, releaseKey } = input;
	if (method !== 'GET' && method !== 'HEAD') return undefined;
	if (expectedMethod !== undefined && method !== expectedMethod) return undefined;
	const released =
		input.fileName === DOWNLOAD_ARCHIVE &&
		input.pathname === DOWNLOAD_PATH &&
		input.search === '' &&
		DOWNLOAD_KEY_SHAPE.test(releaseKey ?? '');
	return released ? { method, key: releaseKey! } : undefined;
}

/** 3. hand-out-mac-app: the stored file, streamed on GET and described on HEAD. */
async function handOutMacApp(
	bucket: NonNullable<App.Platform['env']['DOWNLOADS']>,
	{ method, key }: ReleasedFile
): Promise<Response> {
	try {
		const object: StoredFile | null =
			method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
		const body = method === 'HEAD' ? null : object?.body;
		if (!object || (method === 'GET' && !body)) return notFound();
		const stored = confirm(object, {
			parse: (file) => file as StoredFile,
			match: (file) =>
				(file.key === undefined || file.key === key) &&
				Number.isSafeInteger(file.size) &&
				file.size >= 0
					? 'stored'
					: undefined
		});
		if (!stored.confirmed) return notFound();
		return new Response(body as BodyInit | null, { headers: archiveHeaders(object.size) });
	} catch {
		return textResponse('Unavailable', 503);
	}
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

function textResponse(body: string, status: number): Response {
	return new Response(body, {
		status,
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		}
	});
}

/** One opaque body for every refusal: it names no key, prefix, binding or archive. */
const notFound = () => textResponse('Not found', 404);

/** DownloadsServerFactory: GET and HEAD /downloads/[asset]. */
export async function serveDownloadAsset(
	event: HubApiFactoryEvent,
	expectedMethod?: 'GET' | 'HEAD'
): Promise<Response> {
	if (!mayDownload(null).allowed) return notFound();
	const url = event.url ?? new URL(event.request.url);
	const file = checkReleasedFile({
		fileName: event.params?.asset,
		pathname: url.pathname,
		search: url.search,
		method: event.request.method,
		expectedMethod,
		releaseKey: event.platform?.env?.HARNESS_MAC_DOWNLOAD_KEY
	});
	const bucket = event.platform?.env?.DOWNLOADS;
	return file && bucket ? handOutMacApp(bucket, file) : notFound();
}
