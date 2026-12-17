import type { TrackerHubPayload } from '../../../models/projects-sessions/TrackerHub.types';
import { TrackerHubInputError } from './TrackerHubInputError';

const maxBodyBytes = 8 * 1024 * 1024;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8Encoder = new TextEncoder();

/** Extract the raw origin-form path and query string without normalizing percent-encoding. */
export function rawPathAndQuery(rawUrl: string): string {
	const schemeEnd = rawUrl.indexOf('://');
	const afterAuthority = schemeEnd < 0 ? 0 : rawUrl.indexOf('/', schemeEnd + 3);
	if (afterAuthority < 0) return '/';
	const hashIndex = rawUrl.indexOf('#', afterAuthority);
	return hashIndex < 0 ? rawUrl.slice(afterAuthority) : rawUrl.slice(afterAuthority, hashIndex);
}

/** Read a request body stream up to the byte cap and validate strict UTF-8. */
export async function readTrackerHubBody(
	request: Request,
	maximum: number = maxBodyBytes
): Promise<string> {
	const { body, signal } = request;
	if (!body) return '';
	const reader = body.getReader();
	const cancel = () => void reader.cancel().catch(() => {});
	signal?.addEventListener('abort', cancel, { once: true });
	try {
		const chunks: Uint8Array[] = [];
		let size = 0;
		for (let part = await reader.read(); !part.done; part = await reader.read()) {
			size += part.value.byteLength;
			if (size > maximum) {
				cancel();
				throw new TrackerHubInputError(413, 'body too large');
			}
			chunks.push(part.value);
		}
		signal?.throwIfAborted();
		return decodeUtf8(concatBytes(chunks, size));
	} finally {
		signal?.removeEventListener('abort', cancel);
		reader.releaseLock();
	}
}

export function trackerHubResponse(status: number, payload: TrackerHubPayload): Response {
	const body = JSON.stringify(payload);
	const byteLength = utf8Encoder.encode(body).byteLength;
	return new Response(body, {
		status,
		headers: {
			'content-type': 'application/json',
			'content-length': String(byteLength)
		}
	});
}

/** Map a thrown error to a JSON response; an aborted request stays aborted. */
export function hubErrorResponse(request: Request, error: unknown): Response {
	request.signal?.throwIfAborted();
	if (error instanceof TrackerHubInputError) {
		return trackerHubResponse(error.status, { error: error.message });
	}
	return trackerHubResponse(500, { error: 'internal server error' });
}

function concatBytes(chunks: readonly Uint8Array[], totalSize: number): Uint8Array {
	const merged = new Uint8Array(totalSize);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

function decodeUtf8(bytes: Uint8Array): string {
	try {
		return utf8Decoder.decode(bytes);
	} catch {
		throw new TrackerHubInputError(400, 'invalid UTF-8 body');
	}
}
