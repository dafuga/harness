// @harness-uid u_4idsurvqws
import type { z } from 'zod';
import type { agentChannelConfig } from './agentChannelConfig';

export type AgentChannelConfig = z.infer<typeof agentChannelConfig>;
export type SlackInstallation = Extract<
	AgentChannelConfig['installations'][number],
	{ platform: 'slack' }
>;
