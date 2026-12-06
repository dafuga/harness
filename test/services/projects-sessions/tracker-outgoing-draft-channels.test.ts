import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAgentChannelSettings } from '../../../src/services/projects-sessions/tracker-node-service/configuredAgentChannels';
import {
	fleetPath,
	itemId,
	outgoingDraftFixture as fixture,
	ownerPath
} from '../../support/trackerOutgoingDraftFixture';

test('only the owner grant can list or assign provisioned channels through the Hub gateway', async () => {
	vi.stubEnv('HARNESS_AGENT_CHANNEL_MOCK', '1');
	onTestFinished(() => void vi.unstubAllEnvs());
	const source = { platform: 'telegram', installationId: 'dev-telegram' };
	const agent = { agentId: 'helper' };
	const config = parseAgentChannelSettings(
		{
			environment: 'development',
			installations: [{ ...source, botId: '12345678', botUsername: 'harness_fixture_bot' }],
			agents: [{ id: agent.agentId, itemId }],
			bindings: [
				{
					...source,
					...agent,
					name: 'Team updates',
					id: 'team',
					revision: 1,
					account: 'Fixture bot',
					senderIds: ['12'],
					channelId: '-100000067',
					initiallyConnected: false
				}
			]
		},
		() => {}
	);
	const { call, fleet, owner } = fixture(config);
	const listing = { action: 'agent-channel-list', ...agent };
	expect(await call(ownerPath, listing, fleet)).toMatchObject({ status: 403 });
	expect(await call(fleetPath, listing, fleet)).toMatchObject({ status: 400 });
	const allowed = await call(ownerPath, listing, owner);
	expect(await allowed.json()).toEqual({
		mock: true,
		rooms: [
			{
				id: 'team',
				platform: 'telegram',
				name: 'Team updates',
				installation: 'Telegram bot',
				revision: 'config-1',
				state: 'available'
			}
		]
	});
	const command = {
		...agent,
		roomId: 'team',
		revision: 'config-1',
		action: 'agent-channel-connect'
	};
	const connected = await call(ownerPath, command, owner);
	expect(await connected.json()).toMatchObject({ rooms: [{ id: 'team', state: 'connected' }] });
	expect(await call(ownerPath, command, owner)).toMatchObject({ status: 409 });
});
