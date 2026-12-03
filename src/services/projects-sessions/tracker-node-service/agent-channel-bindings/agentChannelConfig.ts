// @harness-uid u_a5mehypv7x
import { z } from 'zod';
import {
	appId,
	botId,
	channelId,
	teamId,
	userId
} from '../../../../adapters/agents-providers/slack-adapter/slackWire';
import { telegramGroupId } from '../../../../adapters/agents-providers/telegram-adapter/telegramWire';

const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u);
const path = z.string().startsWith('/').max(1024);
const minute = z.int().min(0).max(1439);
const timeZone = z
	.string()
	.max(128)
	.refine((zone) => {
		try {
			return Boolean(new Intl.DateTimeFormat('en-GB', { timeZone: zone }));
		} catch {
			return false;
		}
	});

const slack = z.strictObject({
	platform: z.literal('slack'),
	installationId: key,
	workspaceId: teamId,
	appId,
	botId,
	botUserId: userId,
	botDriver: path.optional(),
	socketDriver: path.optional()
});
const telegram = z.strictObject({
	platform: z.literal('telegram'),
	installationId: key,
	botId: z.string().regex(/^[1-9][0-9]{0,15}$/u),
	botUsername: z.string().regex(/^[A-Za-z0-9_]{5,32}$/u),
	driver: path.optional()
});
const sharedBinding = {
	name: z.string().trim().min(1).max(100).optional(),
	installationLabel: z.string().trim().min(1).max(100).optional(),
	eligibleAgentIds: z.array(key).min(1).max(100).optional(),
	initiallyConnected: z.boolean().default(true),
	id: key,
	revision: z.int().positive(),
	installationId: key,
	agentId: key,
	account: z.string().trim().min(1).max(100),
	replyMode: z.enum(['review', 'auto']).default('review'),
	quiet: z.strictObject({ start: minute, end: minute, timeZone }).optional()
};
const slackBinding = z.strictObject({
	...sharedBinding,
	platform: z.literal('slack'),
	channelId,
	senderIds: z.array(userId).min(1).max(1000)
});
const telegramBinding = z.strictObject({
	...sharedBinding,
	platform: z.literal('telegram'),
	channelId: telegramGroupId,
	senderIds: z
		.array(z.string().regex(/^[1-9][0-9]{0,15}$/u))
		.min(1)
		.max(1000)
});
export const agentChannelConfig = z.strictObject({
	environment: z.enum(['development', 'staging', 'production']),
	auditPath: path.optional(),
	installations: z
		.array(z.discriminatedUnion('platform', [slack, telegram]))
		.min(1)
		.max(50),
	bindings: z
		.array(z.discriminatedUnion('platform', [slackBinding, telegramBinding]))
		.min(1)
		.max(500),
	agents: z
		.array(
			z.strictObject({
				id: key,
				itemId: z.string().regex(/^[a-z0-9]{10}$/u),
				driver: path.optional()
			})
		)
		.min(1)
		.max(100)
});
