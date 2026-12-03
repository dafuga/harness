// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

/** Commands that take only words. */
export function wordRequest(command: string, words: string[]): NativeTrackerRequest | undefined {
	if (command === 'reply') return replyRequest(words);
	return command === 'review' ? reviewRequest(words) : undefined;
}

/** Answers one Hub message; the id carries its thread, so nothing else is needed. */
function replyRequest([id, ...text]: string[]): NativeTrackerRequest {
	if (!id || !text.length) throw new TypeError('usage: tracker reply <message id> <text...>');
	return {
		method: 'POST',
		path: '/messages/' + encodeURIComponent(id) + '/reply',
		body: { text: text.join(' ') }
	};
}

/** The review queue, or one item's review and any answer to it. */
function reviewRequest(words: string[]): NativeTrackerRequest {
	if (words.length > 1) throw new TypeError('usage: tracker review [id]');
	const path = words.length ? '/review/' + encodeURIComponent(words[0]) : '/review';
	return { method: 'GET', path };
}
