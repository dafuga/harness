import type { XFeedSource } from './xFeed.types';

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

/** Synthetic fixture using the existing X digest's browser reader response shape. */
export function mockXFeed(source: XFeedSource) {
	return textBySource[source].map(([id, text]) => ({
		id,
		author: 'demo_publisher',
		name: 'Demo publisher',
		text,
		counts: '3 replies, 12 reposts, 24 likes'
	}));
}
