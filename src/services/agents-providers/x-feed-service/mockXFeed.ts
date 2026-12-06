// @harness-uid u_yx45gclx3s
import { XFeedError } from './XFeedError';
import type { MockPostSeed } from './mockXFeed.types';
import type { XFeedMockCase, XFeedReadableSource } from './xFeed.types';

const HOUR_MS = 60 * 60 * 1000;

const seedBySource: Record<XFeedReadableSource, readonly MockPostSeed[]> = {
	following: [
		{
			id: '1000001',
			text: 'The November release notes are up. The timeline is faster on mobile.',
			ageHours: 2,
			counts: '3 replies, 12 reposts, 24 likes'
		},
		{
			id: '1000002',
			text: 'Our next Lisbon developer meetup covers browser accessibility testing.',
			ageHours: 36,
			counts: '1 reply, 4 reposts, 18 likes'
		}
	],
	forYou: [
		{
			id: '1000003',
			text: 'What I learned from keeping a weekly field notebook.',
			ageHours: 4,
			counts: '5 likes'
		}
	],
	mentions: [
		{
			id: '1000004',
			text: 'Thanks for the accessibility thread. The keyboard example helped.',
			counts: ''
		}
	],
	bookmarks: [
		{
			id: '1000005',
			text: 'A short guide to testing account switches and expired sessions.',
			ageHours: 12,
			counts: '3 replies, 12 reposts, 24 likes'
		}
	],
	list: []
};

export const xFeedMockCases: readonly XFeedMockCase[] = [
	'ok',
	'unavailable',
	'rate-limited',
	'malformed',
	'signed-out',
	'site-check'
];

const mockErrors: Partial<
	Record<
		XFeedMockCase,
		[XFeedMockCase & ('unavailable' | 'rate-limited' | 'signed-out' | 'site-check'), string]
	>
> = {
	unavailable: ['unavailable', 'X feed is unavailable.'],
	'rate-limited': ['rate-limited', 'X is limiting reads. Try again later.'],
	'signed-out': ['signed-out', 'X session is signed out.'],
	'site-check': ['site-check', 'X requested a verification check.']
};

/** Synthetic fixture using the X feed reader's raw row shape without network or browser I/O. */
export function mockXFeed(
	source: XFeedReadableSource,
	mockCase: XFeedMockCase = 'ok',
	now: Date = new Date()
): unknown[] | object {
	const failure = mockErrors[mockCase];
	if (failure) throw new XFeedError(failure[0], failure[1]);
	if (mockCase === 'malformed') return { unexpected: 'reply shape' };
	return seedBySource[source].map((entry) => ({
		id: entry.id,
		author: 'demo_publisher',
		name: 'Demo publisher',
		time:
			entry.ageHours === undefined
				? ''
				: new Date(now.getTime() - entry.ageHours * HOUR_MS).toISOString(),
		text: entry.text,
		counts: entry.counts ?? ''
	}));
}
