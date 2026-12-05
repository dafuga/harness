import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	mockXFeed,
	xFeedMockCases
} from '../../src/services/agents-providers/x-feed-service/mockXFeed';

const unitId = 'service.agents-providers-x-feed-service-mock-xfeed';
const symbol = 'mockXFeed';

function record(
	state: string,
	cases: Array<{ name: string; input: unknown } & ({ output: unknown } | { error: unknown })>
) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function thrownMessage(call: () => unknown): string {
	try {
		call();
	} catch (caught) {
		return (caught as Error).message;
	}
	throw new Error('Expected the call to throw.');
}

test('The default case returns synthetic posts in the reader shape', () => {
	const forYou = mockXFeed('forYou');
	const following = mockXFeed('following') as Array<{ id: string }>;
	const mentions = mockXFeed('mentions') as Array<{ id: string }>;
	const bookmarks = mockXFeed('bookmarks') as Array<{ id: string }>;
	const list = mockXFeed('list');

	expect(forYou).toStrictEqual([
		{
			id: '1000003',
			author: 'demo_publisher',
			name: 'Demo publisher',
			text: 'What I learned from keeping a weekly field notebook.',
			counts: '3 replies, 12 reposts, 24 likes'
		}
	]);
	expect(following.map((post) => post.id)).toStrictEqual(['1000001', '1000002']);
	expect(mentions.map((post) => post.id)).toStrictEqual(['1000004']);
	expect(bookmarks.map((post) => post.id)).toStrictEqual(['1000005']);
	expect(list).toStrictEqual([]);
	record('ok-reply', [
		{
			name: 'forYou returns the reader-shaped demo post',
			input: { source: 'forYou' },
			output: forYou
		},
		{
			name: 'following returns ids 1000001 and 1000002',
			input: { source: 'following' },
			output: following.map((post) => post.id)
		},
		{
			name: 'mentions returns id 1000004',
			input: { source: 'mentions' },
			output: mentions.map((post) => post.id)
		},
		{
			name: 'bookmarks returns id 1000005',
			input: { source: 'bookmarks' },
			output: bookmarks.map((post) => post.id)
		},
		{ name: 'list returns an empty array', input: { source: 'list' }, output: list }
	]);
});

test('Unavailable and rate-limited cases throw', () => {
	const unavailable = thrownMessage(() => mockXFeed('following', 'unavailable'));
	const limited = thrownMessage(() => mockXFeed('following', 'rate-limited'));

	expect(unavailable).toBe('X feed is unavailable.');
	expect(limited).toBe('X is limiting reads. Try again later.');
	record('error-cases', [
		{
			name: 'unavailable case throws the unavailable message',
			input: { source: 'following', mockCase: 'unavailable' },
			error: unavailable
		},
		{
			name: 'rate-limited case throws the rate-limit message',
			input: { source: 'following', mockCase: 'rate-limited' },
			error: limited
		}
	]);
});

test('The malformed case returns an unexpected object', () => {
	const malformed = mockXFeed('list', 'malformed');

	expect(malformed).toStrictEqual({ unexpected: 'reply shape' });
	record('malformed-case', [
		{
			name: 'malformed case returns the unexpected reply shape',
			input: { source: 'list', mockCase: 'malformed' },
			output: malformed
		}
	]);
});

test('The exported case list names all four cases', () => {
	expect(xFeedMockCases).toEqual(['ok', 'unavailable', 'rate-limited', 'malformed']);
	record('case-list', [
		{
			name: 'exported case list names ok, unavailable, rate-limited and malformed',
			input: { export: 'xFeedMockCases' },
			output: [...xFeedMockCases]
		}
	]);
});
