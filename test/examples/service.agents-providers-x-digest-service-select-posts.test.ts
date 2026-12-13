import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { selectPosts } from '../../src/services/agents-providers/x-digest-service/selectPosts';
import type { XFeeds, XPost } from '../../src/core/agents-providers/xDigest.types';

const unitId = 'service.agents-providers-x-digest-service-select-posts';

function post(id: string, likes: number, reposts = 0, replies = 0): XPost {
	return {
		id,
		author: 'a',
		name: 'A',
		time: 'not recorded',
		text: 't',
		link: `https://x.com/a/status/${id}`,
		counts: { likes, reposts, replies }
	};
}

const ids = (posts: XPost[]) => posts.map((item) => item.id);

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases(
		{ unitId, symbol: 'selectPosts', state, evidence: 'examples-cases', file: `${state}.json` },
		[{ name, input, output }]
	);
}

test('Skips seen posts, keeps mention order and ranks home feeds by engagement', () => {
	const feeds: XFeeds = {
		mentions: [post('p1', 1), post('p2', 2), post('p3', 3)],
		following: [post('x', 1), post('y', 10)],
		forYou: [post('y', 10), post('z', 0, 1, 0)]
	};
	const seen = new Set(['p1']);
	const limits = { mentions: 1, following: 2, forYou: 2, scan: 50 };
	const picked = selectPosts(feeds, seen, limits);

	expect(ids(picked.mentions)).toEqual(['p2']);
	expect(ids(picked.following)).toEqual(['y', 'x']);
	expect(ids(picked.forYou)).toEqual(['z']);
	record(
		'skips-seen-and-ranks-home-feeds',
		'seen p1 is skipped, mentions keep order, and forYou drops y because following already took it',
		{ feeds, seen: Array.from(seen), limits },
		picked
	);
});

test('Weights reposts three times and replies twice', () => {
	const feeds: XFeeds = {
		mentions: [],
		following: [post('a', 5), post('b', 0, 2, 0), post('c', 0, 0, 3)],
		forYou: []
	};
	const limits = { mentions: 0, following: 3, forYou: 0, scan: 50 };
	const picked = selectPosts(feeds, new Set(), limits);

	expect(ids(picked.following)).toEqual(['b', 'c', 'a']);
	expect(ids(feeds.following)).toEqual(['a', 'b', 'c']);
	record(
		'score-weights-reposts-and-replies',
		'scores 5, 6 and 6 rank b and c above a, and the input following order is unchanged',
		{ feeds, seen: [], limits },
		picked
	);
});

test('Picks nothing when every limit is zero', () => {
	const feeds: XFeeds = {
		mentions: [post('p1', 1)],
		following: [post('f1', 1)],
		forYou: [post('y1', 1)]
	};
	const limits = { mentions: 0, following: 0, forYou: 0, scan: 0 };
	const picked = selectPosts(feeds, new Set(), limits);

	expect(picked).toEqual({ mentions: [], following: [], forYou: [] });
	record(
		'zero-limits-pick-nothing',
		'zero limits pick nothing even when every feed has an unseen post',
		{ feeds, seen: [], limits },
		picked
	);
});
