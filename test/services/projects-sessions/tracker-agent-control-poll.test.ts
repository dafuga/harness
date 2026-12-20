import { expect, it } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { pollAgentControls } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentControlPoll';
import {
	createSpokeJournal,
	fixtureNode,
	fixtureSecret
} from './tracker-spoke-sync/trackerSpokeFixture';

const command = {
	actor: 'owner',
	requestId: 'request',
	project: 'sample',
	host: fixtureNode,
	run: 7,
	action: 'pause',
	itemId: 'item',
	startedAt: 100,
	position: 0
};
const now = 1_800_000_000_000;
const options = {
	store: createSpokeJournal(),
	link: { secret: fixtureSecret, nodeScoped: true, now: () => now, transport: async () => null },
	runs: { activeLocal: () => [] }
};

function response(request: object, commands: unknown[], peer = fixtureNode, time = now) {
	const signature = new TrackerSyncAuthService(fixtureSecret).authorizationHeader(
		{
			method: 'RESPONSE',
			pathAndQuery: '/sync/agent-controls/poll',
			body: JSON.stringify([peer, JSON.stringify(request), commands])
		},
		time
	);
	return { commands, signature };
}

it('binds the signed batch to the requesting node and a fresh challenge', async () => {
	let saved: unknown;
	const first = await pollAgentControls(options, async (_, request) => {
		saved = response(request, [{ ...command, status: 'pending' }]);
		return saved;
	});
	expect(first).toEqual([command]);
	await expect(pollAgentControls(options, async () => saved)).rejects.toThrow('signature');
	for (const [host, at] of [
		['other', now],
		[fixtureNode, now - 300_001]
	] as const) {
		await expect(
			pollAgentControls(options, async (_, request) => response(request, [command], host, at))
		).rejects.toThrow('signature');
	}
});

it.each([
	{ itemId: undefined },
	{ itemId: ' ' },
	{ startedAt: null },
	{ startedAt: undefined },
	{ startedAt: 0 },
	{ startedAt: 1.5 },
	{ startedAt: '100' },
	{ pid: 7 }
])('rejects the whole signed batch for malformed run identity %o', async (patch) => {
	await expect(
		pollAgentControls(options, async (_, request) =>
			response(request, [command, { ...command, ...patch }])
		)
	).rejects.toThrow();
});
