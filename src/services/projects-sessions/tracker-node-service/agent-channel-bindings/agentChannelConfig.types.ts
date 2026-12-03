// @harness-uid u_a5mehypv7x
import type { z } from 'zod';
import type { agentChannelConfig } from './agentChannelConfig';

export type AgentChannelConfig = z.infer<typeof agentChannelConfig>;
export type SlackInstallation = Extract<
	AgentChannelConfig['installations'][number],
	{ platform: 'slack' }
>;
