import { afterEach, expect, test, vi } from 'vitest';
import { AgentToolSafetyService, XFeedService, xFeedToolName } from '../../src/lib/runtime';
import { xFeedSources } from '../../src/services/agents-providers/x-feed-service/xFeed.types';
import { agentId, fixture } from './agents-providers/agent-tool-safety.fixtures';

afterEach(() => vi.unstubAllGlobals());

function mockBroker() {
	const { options, policy, events } = fixture();
	const reader = new XFeedService({ development: true, mock: true });
	const broker = new AgentToolSafetyService({
		...options,
		tools: { [xFeedToolName]: reader.agentTool() },
		policy: () => ({
			...policy,
			declaredTools: [xFeedToolName],
			grants: [{ tool: xFeedToolName, resource: 'x:mock:following' }]
		})
	});
	return { broker, events, reader };
}

function proposal(input: unknown, tool = xFeedToolName) {
	return JSON.stringify({ tool, input });
}

test('an authorized agent reads fixtures through the broker without network or payload logging', async () => {
	const network = vi.fn(() => {
		throw new Error('Unexpected network traffic');
	});
	vi.stubGlobal('fetch', network);
	const { broker, events, reader } = mockBroker();
	const result = await broker.submit(agentId, proposal({ source: 'following' }));
	expect(result).toEqual({ status: 'executed', output: await reader.read('following') });
	expect(
		await Promise.all(xFeedSources.map(async (source) => (await reader.read(source)).posts.length))
	).toEqual([2, 1, 1, 1, 0]);
	expect(network).not.toHaveBeenCalled();
	expect(JSON.stringify(events)).not.toContain('demo_publisher');
});

test('the broker refuses missing grants, model-supplied destinations and write tools', async () => {
	const { broker } = mockBroker();
	await expect(broker.submit(agentId, proposal({ source: 'bookmarks' }))).resolves.toEqual({
		status: 'denied',
		reason: 'not-authorized'
	});
	await expect(
		broker.submit(agentId, proposal({ source: 'following', accountId: '2' }))
	).resolves.toEqual({ status: 'denied', reason: 'invalid-proposal' });
	await expect(broker.submit(agentId, proposal({ text: 'Reply' }, 'reply_on_x'))).resolves.toEqual({
		status: 'denied',
		reason: 'unknown-tool'
	});
});

test('mock requires both an explicit switch and a development host', () => {
	expect(() => new XFeedService({ development: false, mock: true })).toThrow(
		'X feed is unavailable.'
	);
	expect(() => new XFeedService({ development: true, mock: false })).toThrow(
		'X feed is unavailable.'
	);
});

test.each([
	['unavailable', 'X feed is unavailable.'],
	['rate-limited', 'X is limiting reads. Try again later.'],
	['malformed', 'X returned an unreadable feed.']
] as const)('the %s fixture fails the read instead of looking empty', async (mockCase, message) => {
	const reader = new XFeedService({ development: true, mock: true, mockCase });
	await expect(reader.read('following')).rejects.toThrow(message);
});
