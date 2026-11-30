import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXPosts } from '../../src/services/agents-providers/x-feed-reader-service/parseXPosts';

const unitId = 'service.agents-providers-x-feed-reader-service-parse-xposts';
const symbol = 'parseXPosts';
const raw = {
	id: '123',
	author: 'demo_user',
	name: 'Demo',
	text: 'hi',
	counts: '3 replies, 12 reposts, 1,204 likes'
};

function withCounts(counts: string) {
	return { ...raw, counts };
}

test('parses-counts: a valid post gets numeric counts and loses the raw label', () => {
	const result = parseXPosts([{ ...raw, extra: 1 }]);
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
		{
			unitId,
			symbol,
			state: 'parses-counts',
			evidence: 'examples-cases',
			file: 'parses-counts.json'
		},
		[
			{
				name: 'valid post with extra field returns numeric counts and no raw label',
				input: [{ ...raw, extra: 1 }],
				output: result
			}
		]
	);
});

test('singular-missing-case: singular, differently-cased and missing figures are handled', () => {
	const singular = parseXPosts([withCounts('1 Reply, 1 REPOST, 1 like')])[0];
	const empty = parseXPosts([withCounts('')])[0];
	const likeness = parseXPosts([withCounts('5 likeness')])[0];
	expect([singular.replies, singular.reposts, singular.likes]).toStrictEqual([1, 1, 1]);
	expect([empty.likes, empty.reposts, empty.replies]).toStrictEqual([0, 0, 0]);
	expect(likeness.likes).toBe(0);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'singular-missing-case',
			evidence: 'examples-cases',
			file: 'singular-missing-case.json'
		},
		[
			{
				name: 'singular and differently-cased labels count as 1 each',
				input: [withCounts('1 Reply, 1 REPOST, 1 like')],
				output: [singular]
			},
			{
				name: 'empty label yields zero counts',
				input: [withCounts('')],
				output: [empty]
			},
			{
				name: 'likeness does not match the likes figure',
				input: [withCounts('5 likeness')],
				output: [likeness]
			}
		]
	);
});

test('drops-bad-address: posts without a well-formed id or author are dropped and order is kept', () => {
	const input = [
		raw,
		{ ...raw, id: '' },
		{ ...raw, id: '12a' },
		{ ...raw, id: '1'.repeat(26) },
		{ ...raw, author: '' },
		{ ...raw, author: 'a-b' },
		{ ...raw, author: 'a'.repeat(16) },
		{ ...raw, id: '1'.repeat(25), author: 'a'.repeat(15) }
	];
	const result = parseXPosts(input);
	const ids = result.map((post) => post.id);
	expect(ids).toStrictEqual(['123', '1'.repeat(25)]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-bad-address',
			evidence: 'examples-cases',
			file: 'drops-bad-address.json'
		},
		[
			{
				name: 'malformed ids and authors are dropped while well-formed posts keep their order',
				input,
				output: { ids }
			}
		]
	);
});

test('invalid-shape-empty: any malformed element or non-array yields an empty list', () => {
	const malformed: Array<[string, unknown]> = [
		['undefined', undefined],
		['null', null],
		['object', {}],
		['string', 'x'],
		['empty array', []],
		['one bad element', [raw, { ...raw, text: 5 }]]
	];
	const results = malformed.map(([, value]) => parseXPosts(value as never));
	for (const result of results) expect(result).toStrictEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'invalid-shape-empty',
			evidence: 'examples-cases',
			file: 'invalid-shape-empty.json'
		},
		malformed.map(([name, value], index) => ({
			name: `${name} input returns an empty list`,
			input: value,
			output: results[index]
		}))
	);
});
