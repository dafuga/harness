import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	XFeedService,
	xFeedSource,
	xFeedSources,
	xFeedToolName
} from '../../src/services/agents-providers/XFeedService';
import type { XFeedMockCase } from '../../src/services/agents-providers/x-feed-service/xFeed.types';

type ExampleCases = Parameters<typeof recordExampleCases>[1];

const unit = {
	unitId: 'service.agents-providers-xfeed',
	symbol: 'XFeedService',
	evidence: 'examples-cases'
};

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('construction is refused unless development and mock are both on', () => {
	const refused = [
		{ development: false, mock: true },
		{ development: true, mock: false },
		{ development: false, mock: false }
	];
	for (const options of refused) {
		expect(() => new XFeedService(options)).toThrow('X feed is unavailable.');
	}
	expect(console.info).not.toHaveBeenCalled();

	const service = new XFeedService({ development: true, mock: true });
	expect(service).toBeInstanceOf(XFeedService);
	expect(console.info).toHaveBeenCalledWith('MOCK X feed enabled');

	recordExampleCases(
		{ ...unit, state: 'requires-development-mock', file: 'requires-development-mock.json' },
		[
			...refused.map((options) => ({
				name: `development ${options.development} mock ${options.mock} is refused`,
				input: options,
				error: 'X feed is unavailable.'
			})),
			{
				name: 'development and mock on logs the mock enablement',
				input: { development: true, mock: true },
				output: [['MOCK X feed enabled']]
			}
		]
	);
});

test('read returns parsed mock posts and accepts an empty list', async () => {
	const service = new XFeedService({ development: true, mock: true });
	const forYou = await service.read('forYou');
	const list = await service.read('list');

	expect(forYou).toStrictEqual({
		source: 'forYou',
		mock: true,
		posts: [
			{
				id: '1000003',
				author: 'demo_publisher',
				name: 'Demo publisher',
				text: 'What I learned from keeping a weekly field notebook.',
				likes: 24,
				reposts: 12,
				replies: 3
			}
		]
	});
	expect(list).toEqual({ source: 'list', mock: true, posts: [] });

	recordExampleCases({ ...unit, state: 'read-snapshot', file: 'read-snapshot.json' }, [
		{ name: 'forYou returns the parsed mock post', input: 'forYou', output: forYou },
		{ name: 'list returns an empty valid feed', input: 'list', output: list }
	]);
});

test('mock failure cases reject with their stated messages', async () => {
	const failures: Array<[XFeedMockCase, string]> = [
		['malformed', 'X returned an unreadable feed.'],
		['unavailable', 'X feed is unavailable.'],
		['rate-limited', 'X is limiting reads. Try again later.']
	];
	const cases: ExampleCases = [];
	for (const [mockCase, message] of failures) {
		const service = new XFeedService({ development: true, mock: true, mockCase });
		await expect(service.read('following')).rejects.toThrow(message);
		cases.push({ name: `${mockCase} read rejects`, input: 'following', error: message });
	}
	recordExampleCases({ ...unit, state: 'read-failures', file: 'read-failures.json' }, cases);
});

test('the current-grant check runs first and its error stops the read', async () => {
	const unavailable = new XFeedService({
		development: true,
		mock: true,
		mockCase: 'unavailable'
	});
	await expect(
		unavailable.read('following', () => {
			throw new Error('revoked');
		})
	).rejects.toThrow('revoked');

	const service = new XFeedService({ development: true, mock: true });
	const assertCurrent = vi.fn();
	await service.read('following', assertCurrent);
	expect(assertCurrent).toHaveBeenCalledTimes(1);

	recordExampleCases(
		{ ...unit, state: 'assert-current-first', file: 'assert-current-first.json' },
		[
			{
				name: 'revoked grant stops an unavailable read',
				input: 'following',
				error: 'revoked'
			},
			{
				name: 'normal read checks the current grant once',
				input: 'following',
				output: { checks: assertCurrent.mock.calls.length }
			}
		]
	);
});

test('the broker tool prepares a network read for a valid source', async () => {
	const service = new XFeedService({ development: true, mock: true });
	const tool = service.agentTool();
	expect(tool.action).toBe('network-read');

	const prepared = tool.prepare({ source: 'mentions' });
	expect(prepared).toMatchObject({
		resource: 'x:mock:mentions',
		summary: 'Read sample X posts from mentions.'
	});
	const check = vi.fn();
	const result = await prepared?.execute(check);
	expect(result).toMatchObject({ source: 'mentions', mock: true });
	expect(check).toHaveBeenCalledTimes(1);

	const rejected = tool.prepare({ source: 'x' });
	expect(rejected).toBeUndefined();

	recordExampleCases({ ...unit, state: 'agent-tool-prepare', file: 'agent-tool-prepare.json' }, [
		{
			name: 'network read prepares the mentions source',
			input: { source: 'mentions' },
			output: {
				action: tool.action,
				resource: prepared?.resource,
				summary: prepared?.summary
			}
		},
		{
			name: 'mentions read resolves after one grant check',
			input: { source: 'mentions' },
			output: { ...(result as object), checks: check.mock.calls.length }
		},
		{ name: 'unknown source is not prepared', input: { source: 'x' }, output: null }
	]);
});

test('only an object with exactly one known source key is accepted', () => {
	expect(xFeedSources).toEqual(['following', 'forYou', 'mentions', 'bookmarks', 'list']);
	expect(xFeedToolName).toBe('read_my_x_feed');

	const cases: ExampleCases = [];
	for (const source of xFeedSources) {
		expect(xFeedSource({ source })).toBe(source);
		cases.push({ name: `${source} source is accepted`, input: { source }, output: source });
	}

	const rejected: Array<[string, unknown]> = [
		['undefined input', undefined],
		['null input', null],
		['bare string', 'list'],
		['array input', []],
		['empty object', {}],
		['unknown source', { source: 'other' }],
		['extra key', { source: 'list', extra: 1 }],
		['wrong key', { other: 'list' }],
		['inherited source', Object.create({ source: 'list' })]
	];
	for (const [name, input] of rejected) {
		expect(xFeedSource(input)).toBeUndefined();
		cases.push({ name: `${name} is rejected`, input, output: null });
	}

	cases.push({
		name: 'tool name is read_my_x_feed',
		input: 'xFeedToolName',
		output: xFeedToolName
	});
	recordExampleCases(
		{ ...unit, state: 'source-validation', file: 'source-validation.json' },
		cases
	);
});
