import { afterEach, expect, test, vi } from 'vitest';
import {
	AgentToolSafetyService,
	MockXFeedAdapter,
	XFeedService,
	createXFeedProvider,
	xFeedToolName
} from '../../src/lib/runtime';
import { xFeedSources } from '../../src/services/agents-providers/XFeedService';
import { agentId, fixture } from './agents-providers/agent-tool-safety.fixtures';

afterEach(() => vi.unstubAllGlobals());

const fixedNow = () => new Date('2026-12-06T12:00:00.000Z');

function mockBroker() {
	const { options, policy, events } = fixture();
	const reader = new XFeedService({ development: true, mock: true, now: fixedNow, log: () => {} });
	const broker = new AgentToolSafetyService({
		...options,
		tools: { [xFeedToolName]: reader.agentTool() },
		policy: () => ({
			...policy,
			declaredTools: [xFeedToolName],
			grants: [
				{ tool: xFeedToolName, resource: 'x:mock:following' },
				{ tool: xFeedToolName, resource: 'x:mock:all' }
			]
		})
	});
	return { broker, events, reader };
}

function proposal(input: unknown, tool = xFeedToolName) {
	return JSON.stringify({ tool, input });
}

test('an authorized agent reads fixtures with time, link, counts, since, and limit without network', async () => {
	const network = vi.fn(() => {
		throw new Error('Unexpected network traffic');
	});
	vi.stubGlobal('fetch', network);
	const { broker, events, reader } = mockBroker();
	const result = await broker.submit(agentId, proposal({ source: 'following' }));
	expect(result).toEqual({ status: 'executed', output: await reader.read('following') });
	expect(
		await Promise.all(xFeedSources.map(async (source) => (await reader.read(source)).posts.length))
	).toEqual([2, 1, 1, 1, 0, 4]);
	const windowed = await broker.submit(
		agentId,
		proposal({ source: 'all', since: '24h', limit: 2 })
	);
	expect(windowed).toEqual({
		status: 'executed',
		output: {
			source: 'all',
			mock: true,
			since: '24h',
			limit: 2,
			posts: [
				expect.objectContaining({
					id: '1000001',
					time: '2026-12-06T10:00:00.000Z',
					link: 'https://x.com/demo_publisher/status/1000001',
					counts: { likes: 24, reposts: 12, replies: 3 }
				}),
				expect.objectContaining({
					id: '1000003',
					time: '2026-12-06T08:00:00.000Z',
					counts: { likes: 5, reposts: 'not recorded', replies: 'not recorded' }
				})
			]
		}
	});
	const mentions = await reader.read('mentions');
	expect(mentions.posts[0]).toMatchObject({
		id: '1000004',
		time: 'not recorded',
		link: 'https://x.com/demo_publisher/status/1000004',
		counts: { likes: 'not recorded', reposts: 'not recorded', replies: 'not recorded' }
	});
	expect(network).not.toHaveBeenCalled();
	expect(JSON.stringify(events)).not.toContain('demo_publisher');
});

test('the broker refuses missing grants, model-supplied destinations, invalid windows, and write tools', async () => {
	const { broker } = mockBroker();
	await expect(broker.submit(agentId, proposal({ source: 'bookmarks' }))).resolves.toEqual({
		status: 'denied',
		reason: 'not-authorized'
	});
	await expect(
		broker.submit(agentId, proposal({ source: 'following', accountId: '2' }))
	).resolves.toEqual({ status: 'denied', reason: 'invalid-proposal' });
	await expect(
		broker.submit(agentId, proposal({ source: 'following', since: 'bad-window' }))
	).resolves.toEqual({ status: 'denied', reason: 'invalid-proposal' });
	await expect(
		broker.submit(agentId, proposal({ source: 'following', limit: 0 }))
	).resolves.toEqual({ status: 'denied', reason: 'invalid-proposal' });
	await expect(broker.submit(agentId, proposal({ text: 'Reply' }, 'reply_on_x'))).resolves.toEqual({
		status: 'denied',
		reason: 'unknown-tool'
	});
});

test('mock requires both an explicit switch and non-production env, and never constructs live provider', () => {
	const createLiveProvider = vi.fn(() => {
		throw new Error('Live provider should never be constructed in mock mode');
	});
	const log = vi.fn();
	const provider = createXFeedProvider(
		{ HARNESS_X_FEED_MOCK: '1', NODE_ENV: 'test' },
		{ createLiveProvider, log }
	);
	expect(provider).toBeInstanceOf(MockXFeedAdapter);
	expect(createLiveProvider).not.toHaveBeenCalled();
	expect(log).toHaveBeenCalledWith('MOCK X feed enabled');

	expect(() =>
		createXFeedProvider(
			{ HARNESS_X_FEED_MOCK: '1', NODE_ENV: 'production' },
			{ createLiveProvider }
		)
	).toThrow('X feed is unavailable.');
	expect(createLiveProvider).not.toHaveBeenCalled();
	expect(() => new XFeedService({ development: false, mock: true })).toThrow(
		'X feed is unavailable.'
	);
	expect(() => new XFeedService({ development: true, mock: false })).toThrow(
		'X feed is unavailable.'
	);
});

test.each([
	['unavailable', 'unavailable', 'X feed is unavailable.'],
	['rate-limited', 'rate-limited', 'X is limiting reads. Try again later.'],
	['malformed', 'malformed', 'X returned an unreadable feed.'],
	['signed-out', 'signed-out', 'X session is signed out.'],
	['site-check', 'site-check', 'X requested a verification check.']
] as const)(
	'the %s fixture fails the read with structured error instead of looking empty',
	async (mockCase, code, message) => {
		const reader = new XFeedService({ development: true, mock: true, mockCase, log: () => {} });
		await expect(reader.read('following')).rejects.toMatchObject({ code, message });
	}
);
