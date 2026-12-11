import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXPosts } from '../../src/services/agents-providers/x-feed-reader-service/parseXPosts';

const unitId = 'service.agents-providers-x-feed-reader-service-parse-xposts';
const symbol = 'parseXPosts';
const evidence = 'examples-cases';

const raw = {
	id: '123',
	author: 'demo_user',
	name: 'Demo',
	text: 'hi',
	counts: '3 replies, 12 reposts, 1,204 likes'
};

function withCounts(counts: string) {
	return parseXPosts([{ ...raw, counts }]);
}

test('A valid post gets numeric counts and loses the raw label', () => {
	const result = parseXPosts([{ ...raw, extra: 1 } as never]);

	expect(result).toStrictEqual([
		{
			id: '123',
			author: 'demo_user',
			name: 'Demo',
			text: 'hi',
			likes: 1204,
			reposts: 12,
			replies: 3
		}
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'parses-counts', evidence, file: 'parses-counts.json' },
		[
			{
				name: 'valid post with extra field',
				input: [{ ...raw, extra: 1 }],
				output: result
			}
		]
	);
});

test('Singular, differently-cased and missing figures are handled', () => {
	const singular = withCounts('1 Reply, 1 REPOST, 1 like');
	const empty = withCounts('');
	const likeness = withCounts('5 likeness');

	expect(singular).toStrictEqual([expect.objectContaining({ replies: 1, reposts: 1, likes: 1 })]);
	expect(empty).toStrictEqual([expect.objectContaining({ replies: 0, reposts: 0, likes: 0 })]);
	expect(likeness).toStrictEqual([expect.objectContaining({ likes: 0 })]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'singular-missing-case',
			evidence,
			file: 'singular-missing-case.json'
		},
		[
			{
				name: 'singular and mixed case labels',
				input: '1 Reply, 1 REPOST, 1 like',
				output: singular[0]
			},
			{ name: 'empty label gives zeros', input: '', output: empty[0] },
			{ name: 'likeness is not a like', input: '5 likeness', output: likeness[0] }
		]
	);
});

test('Posts without a well-formed id or author are dropped and order is kept', () => {
	const longId = '1'.repeat(25);
	const posts = [
		raw,
		{ ...raw, id: '' },
		{ ...raw, id: '12a' },
		{ ...raw, id: '1'.repeat(26) },
		{ ...raw, author: '' },
		{ ...raw, author: 'a-b' },
		{ ...raw, author: 'a'.repeat(16) },
		{ ...raw, id: longId, author: 'a'.repeat(15) }
	];
	const ids = parseXPosts(posts).map((post) => post.id);

	expect(ids).toStrictEqual(['123', longId]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-bad-address',
			evidence,
			file: 'drops-bad-address.json'
		},
		[{ name: 'kept ids in input order', input: posts.length, output: ids }]
	);
});

test('Any malformed element or non-array yields an empty list', () => {
	const bad: unknown[] = [undefined, null, {}, 'x', [], [raw, { ...raw, text: 5 }]];
	const results = bad.map((value) => parseXPosts(value as never));

	for (const result of results) expect(result).toStrictEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'invalid-shape-empty',
			evidence,
			file: 'invalid-shape-empty.json'
		},
		bad.map((value, index) => ({
			name: `invalid input ${index + 1}`,
			input: value,
			output: results[index]
		}))
	);
});
