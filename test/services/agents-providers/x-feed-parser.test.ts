import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { parseXPosts } from '../../../src/services/agents-providers/x-feed-reader-service/parseXPosts';
import { readPostsScript } from '../../../src/services/agents-providers/x-feed-reader-service/xPageScripts';

test('parseXPosts normalizes timestamps, builds links, and never fabricates zero counts', () => {
	const posts = parseXPosts([
		{
			id: '9',
			author: 'someone',
			name: 'Some One',
			time: '2026-12-06T10:00:00+02:00',
			text: 'post 9',
			counts: '1 Reply, 1 REPOST, 1 like'
		},
		{
			id: '10',
			author: 'someone',
			name: 'Some One',
			time: 'not-a-timestamp',
			text: 'post 10',
			counts: '5 likeness'
		}
	]);
	expect(posts).toEqual([
		{
			id: '9',
			author: 'someone',
			name: 'Some One',
			time: '2026-12-06T08:00:00.000Z',
			text: 'post 9',
			link: 'https://x.com/someone/status/9',
			counts: { likes: 1, reposts: 1, replies: 1 }
		},
		{
			id: '10',
			author: 'someone',
			name: 'Some One',
			time: 'not recorded',
			text: 'post 10',
			link: 'https://x.com/someone/status/10',
			counts: { likes: 'not recorded', reposts: 'not recorded', replies: 'not recorded' }
		}
	]);
});

test('readPostsScript extracts datetime attribute when present and falls back cleanly', () => {
	const article = (datetime?: string) => ({
		querySelector: (selector: string) => {
			if (selector === 'a[href*="/status/"] time') {
				return {
					closest: () => ({ getAttribute: () => '/alice/status/12345' }),
					...(datetime === undefined ? {} : { getAttribute: () => datetime })
				};
			}
			if (selector === '[data-testid="User-Name"] span') return { textContent: 'Alice' };
			if (selector === '[data-testid="tweetText"]') return { innerText: 'hello' };
			if (selector === '[role="group"][aria-label]') return { getAttribute: () => '2 likes' };
			return null;
		}
	});
	const result = JSON.parse(
		JSON.stringify(
			runInNewContext(readPostsScript, {
				document: {
					querySelectorAll: () => [article('2026-12-06T10:00:00Z'), article(undefined)]
				}
			})
		)
	);
	expect(result).toEqual([
		{
			id: '12345',
			author: 'alice',
			name: 'Alice',
			time: '2026-12-06T10:00:00Z',
			text: 'hello',
			counts: '2 likes'
		},
		{
			id: '12345',
			author: 'alice',
			name: 'Alice',
			time: '',
			text: 'hello',
			counts: '2 likes'
		}
	]);
});
