// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';
import { nativeTrackerReviewRequest } from './nativeTrackerReviewRequest';
import { nativeTrackerRuleRequest } from './nativeTrackerRule';

/** Commands that take words, not item fields. */
export function wordRequest(
	command: string,
	words: string[],
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest | undefined {
	if (command === 'reply') return replyRequest(words);
	if (command === 'rule') return nativeTrackerRuleRequest(words, values);
	if (command !== 'review') return undefined;
	return nativeTrackerReviewRequest(words, values.accept === true);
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
