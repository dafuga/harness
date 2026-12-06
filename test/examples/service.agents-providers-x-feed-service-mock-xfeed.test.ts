import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	mockXFeed,
	xFeedMockCases
} from '../../src/services/agents-providers/x-feed-service/mockXFeed';

const unitId = 'service.agents-providers-x-feed-service-mock-xfeed';
const symbol = 'mockXFeed';

function observe(
	run: () => unknown
): { output: unknown; error?: never } | { error: string; output?: never } {
	try {
		return { output: run() };
	} catch (caught) {
		return { error: (caught as Error).message };
	}
}

function idsOf(source: 'following' | 'forYou' | 'mentions' | 'bookmarks' | 'list'): string[] {
	return (mockXFeed(source) as Array<{ id: string }>).map(({ id }) => id);
}

test('the default case returns synthetic posts in the reader shape', () => {
	const forYou = [
		{
			id: '1000003',
			author: 'demo_publisher',
			name: 'Demo publisher',
			text: 'What I learned from keeping a weekly field notebook.',
			counts: '3 replies, 12 reposts, 24 likes'
		}
	];
	expect(mockXFeed('forYou')).toStrictEqual(forYou);
	expect(idsOf('following')).toEqual(['1000001', '1000002']);
	expect(idsOf('mentions')).toEqual(['1000004']);
	expect(idsOf('bookmarks')).toEqual(['1000005']);
	expect(mockXFeed('list')).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'ok-reply',
			evidence: 'examples-cases',
			file: 'ok-reply.json'
		},
		[
			{ name: 'forYou default case', input: ['forYou'], output: forYou },
			{ name: 'following ids', input: ['following'], output: idsOf('following') },
			{ name: 'mentions ids', input: ['mentions'], output: idsOf('mentions') },
			{ name: 'bookmarks ids', input: ['bookmarks'], output: idsOf('bookmarks') },
			{ name: 'list is empty', input: ['list'], output: [] }
		]
	);
});

test('unavailable and rate-limited cases throw', () => {
	const unavailable = observe(() => mockXFeed('following', 'unavailable'));
	const limited = observe(() => mockXFeed('following', 'rate-limited'));
	expect(() => mockXFeed('following', 'unavailable')).toThrow(new Error('X feed is unavailable.'));
	expect(() => mockXFeed('following', 'rate-limited')).toThrow(
		new Error('X is limiting reads. Try again later.')
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'error-cases',
			evidence: 'examples-cases',
			file: 'error-cases.json'
		},
		[
			{ name: 'unavailable throws', input: ['following', 'unavailable'], ...unavailable },
			{ name: 'rate-limited throws', input: ['following', 'rate-limited'], ...limited }
		]
	);
});

test('the malformed case returns an unexpected object', () => {
	const malformed = observe(() => mockXFeed('list', 'malformed'));
	expect(mockXFeed('list', 'malformed')).toStrictEqual({ unexpected: 'reply shape' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'malformed-case',
			evidence: 'examples-cases',
			file: 'malformed-case.json'
		},
		[{ name: 'malformed list reply', input: ['list', 'malformed'], ...malformed }]
	);
});

test('the exported case list names all four cases', () => {
	const cases = [...xFeedMockCases];
	expect(xFeedMockCases).toEqual(['ok', 'unavailable', 'rate-limited', 'malformed']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'case-list',
			evidence: 'examples-cases',
			file: 'case-list.json'
		},
		[{ name: 'exported mock cases', input: [], output: cases }]
	);
});
