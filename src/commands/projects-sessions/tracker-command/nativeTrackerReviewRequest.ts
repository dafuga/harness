// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

/** The review queue, one item's review and any answer to it, or accepting its held block. */
export function nativeTrackerReviewRequest(words: string[], accept: boolean): NativeTrackerRequest {
	const [id] = words;
	if (accept) {
		if (words.length !== 1) throw new TypeError('usage: tracker review <id> --accept');
		return { method: 'POST', path: `/items/${encodeURIComponent(id)}/accept`, body: {} };
	}
	if (words.length > 1) throw new TypeError('usage: tracker review [id]');
	const path = words.length ? '/review/' + encodeURIComponent(id) : '/review';
	return { method: 'GET', path };
}
