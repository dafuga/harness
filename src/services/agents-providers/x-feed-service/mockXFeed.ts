// @harness-uid u_yx45gclx3s
import type { XFeedMockCase, XFeedSource } from './xFeed.types';

const textBySource: Record<XFeedSource, readonly [string, string][]> = {
	following: [
		['1000001', 'The November release notes are up. The timeline is faster on mobile.'],
		['1000002', 'Our next Lisbon developer meetup covers browser accessibility testing.']
	],
	forYou: [['1000003', 'What I learned from keeping a weekly field notebook.']],
	mentions: [['1000004', 'Thanks for the accessibility thread. The keyboard example helped.']],
	bookmarks: [['1000005', 'A short guide to testing account switches and expired sessions.']],
	list: []
};

export const xFeedMockCases: readonly XFeedMockCase[] = [
	'ok',
	'unavailable',
	'rate-limited',
	'malformed'
];

/** Synthetic fixture using the existing X digest's browser reader response shape. */
export function mockXFeed(source: XFeedSource, mockCase: XFeedMockCase = 'ok'): unknown[] | object {
	if (mockCase === 'unavailable') throw new Error('X feed is unavailable.');
	if (mockCase === 'rate-limited') throw new Error('X is limiting reads. Try again later.');
	if (mockCase === 'malformed') return { unexpected: 'reply shape' };
	return textBySource[source].map(([id, text]) => ({
		id,
		author: 'demo_publisher',
		name: 'Demo publisher',
		text,
		counts: '3 replies, 12 reposts, 24 likes'
	}));
}
