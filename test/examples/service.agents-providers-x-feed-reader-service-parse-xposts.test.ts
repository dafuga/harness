import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parseXPosts } from '../../src/services/agents-providers/x-feed-reader-service/parseXPosts';

const unitId = 'service.agents-providers-x-feed-reader-service-parse-xposts';
const symbol = 'parseXPosts';
const evidence = 'examples-cases';

test('Parses like, repost and reply counts from the label', () => {
	const posts = [
		{
			id: '1234567890',
			author: 'dev_one',
			name: 'Dev One',
			text: 'Hello',
			counts: '3 replies, 12 reposts, 1,204 likes'
		}
	];
	const result = parseXPosts(posts);

	expect(result).toEqual([
		{
			id: '1234567890',
			author: 'dev_one',
			name: 'Dev One',
			text: 'Hello',
			likes: 1204,
			reposts: 12,
			replies: 3
		}
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'parses-counts-from-label',
			evidence,
			file: 'parses-counts-from-label.json'
		},
		[
			{
				name: 'a label with replies, reposts and comma-grouped likes yields three numeric counts',
				input: { value: posts },
				output: result
			}
		]
	);
});

test('Drops posts without a well-formed id or author', () => {
	const posts = [
		{ id: 'ad-1', author: 'brand', name: 'Brand', text: 'Buy', counts: '5 likes' },
		{ id: '42', author: 'bad-name', name: 'Bad', text: 'Hi', counts: '2 likes' },
		{ id: '7', author: 'ok', name: 'Ok', text: 'Yes', counts: '' }
	];
	const result = parseXPosts(posts);

	expect(result).toEqual([
		{ id: '7', author: 'ok', name: 'Ok', text: 'Yes', likes: 0, reposts: 0, replies: 0 }
	]);
	expect(result.map((post) => post.id)).toEqual(['7']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-posts-without-well-formed-address',
			evidence,
			file: 'drops-posts-without-well-formed-address.json'
		},
		[
			{
				name: 'ad id and hyphenated author drop; numeric id with empty label keeps zero counts',
				input: { value: posts },
				output: result
			}
		]
	);
});

test('Returns no posts for an invalid page value', () => {
	const notAList = { posts: [] };
	const missingFields = [{ id: '1' }];
	const fromObject = parseXPosts(notAList);
	const fromPartial = parseXPosts(missingFields);

	expect(fromObject).toEqual([]);
	expect(fromPartial).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'returns-empty-for-invalid-shape',
			evidence,
			file: 'returns-empty-for-invalid-shape.json'
		},
		[
			{
				name: 'an object instead of an array yields no posts',
				input: { value: notAList },
				output: fromObject
			},
			{
				name: 'an array entry missing required fields yields no posts',
				input: { value: missingFields },
				output: fromPartial
			}
		]
	);
});
