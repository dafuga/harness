import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	XFeedService,
	xFeedSource,
	xFeedSources,
	xFeedToolName
} from '../../src/services/agents-providers/XFeedService';

const unitId = 'service.agents-providers-xfeed';
const symbol = 'XFeedService';

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name, input, output }
	]);
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('Construction is refused unless both development and mock are on', () => {
	const combos = [
		{ development: false, mock: true },
		{ development: true, mock: false },
		{ development: false, mock: false }
	];
	for (const options of combos) {
		expect(() => new XFeedService(options)).toThrow('X feed is unavailable.');
	}
	expect(console.info).not.toHaveBeenCalled();
	const service = new XFeedService({ development: true, mock: true });
	expect(service).toBeInstanceOf(XFeedService);
	expect(console.info).toHaveBeenCalledWith('MOCK X feed enabled');
	record(
		'requires-development-mock',
		'development and mock must both be true; both-on logs MOCK X feed enabled',
		combos,
		{ constructed: true, log: 'MOCK X feed enabled' }
	);
});

test('read returns parsed mock posts, and an empty list is a valid feed', async () => {
	const service = new XFeedService({ development: true, mock: true });
	const forYou = await service.read('forYou');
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
	const list = await service.read('list');
	expect(list).toEqual({ source: 'list', mock: true, posts: [] });
	record(
		'read-snapshot',
		'forYou returns one parsed post; list returns an empty valid feed',
		'forYou | list',
		{
			forYou,
			list
		}
	);
});

test('Mock failure cases reject', async () => {
	const messages = {
		malformed: 'X returned an unreadable feed.',
		unavailable: 'X feed is unavailable.',
		'rate-limited': 'X is limiting reads. Try again later.'
	};
	for (const mockCase of Object.keys(messages) as (keyof typeof messages)[]) {
		const service = new XFeedService({ development: true, mock: true, mockCase });
		await expect(service.read('following')).rejects.toThrow(messages[mockCase]);
	}
	record(
		'read-failures',
		'malformed, unavailable and rate-limited mock cases reject with their messages',
		Object.keys(messages),
		messages
	);
});

test('The current-grant check runs first and its error stops the read', async () => {
	const unavailable = new XFeedService({ development: true, mock: true, mockCase: 'unavailable' });
	await expect(
		unavailable.read('following', () => {
			throw new Error('revoked');
		})
	).rejects.toThrow('revoked');
	const service = new XFeedService({ development: true, mock: true });
	const check = vi.fn();
	await service.read('following', check);
	expect(check).toHaveBeenCalledTimes(1);
	record(
		'assert-current-first',
		'a throwing grant check stops the read; a normal check runs once',
		'following',
		{ revokedRejects: true, checkCalls: 1 }
	);
});

test('The broker tool prepares a network read for a valid source', async () => {
	const service = new XFeedService({ development: true, mock: true });
	const tool = service.agentTool();
	expect(tool.action).toBe('network-read');
	const prepared = tool.prepare({ source: 'mentions' });
	expect(prepared?.resource).toBe('x:mock:mentions');
	expect(prepared?.summary).toBe('Read sample X posts from mentions.');
	const check = vi.fn();
	const result = await prepared?.execute(check);
	expect(result).toMatchObject({ source: 'mentions', mock: true });
	expect(check).toHaveBeenCalledTimes(1);
	expect(tool.prepare({ source: 'x' })).toBeUndefined();
	record(
		'agent-tool-prepare',
		'valid mentions source prepares a network read; unknown source is undefined',
		{ source: 'mentions' },
		{ resource: prepared?.resource, summary: prepared?.summary, result }
	);
});

test('Only an object with exactly one known source key is accepted', () => {
	for (const source of xFeedSources) {
		expect(xFeedSource({ source })).toBe(source);
	}
	expect(xFeedSources).toEqual(['following', 'forYou', 'mentions', 'bookmarks', 'list']);
	const rejected = [
		undefined,
		null,
		'list',
		[],
		{},
		{ source: 'other' },
		{ source: 'list', extra: 1 },
		{ other: 'list' },
		Object.create({ source: 'list' })
	];
	for (const input of rejected) {
		expect(xFeedSource(input)).toBeUndefined();
	}
	expect(xFeedToolName).toBe('read_my_x_feed');
	record(
		'source-validation',
		'exactly one own known source key is accepted; all other shapes are undefined',
		rejected,
		xFeedSources
	);
});
