import { z } from 'zod';
import type {
	PlatformAuditDetail,
	PlatformAuditEvent,
	PlatformEvent,
	PlatformMessage
} from '../../../core/agents-providers/platformAdapter.types';

const positive = z.int().positive();
const group = z.object({ id: z.int().negative(), type: z.enum(['group', 'supergroup']) });
const username = z.string().regex(/^[A-Za-z0-9_]{5,32}$/);
const author = z.object({ id: positive, is_bot: z.boolean() });
export const telegramBot = author.extend({ is_bot: z.literal(true), username });
export const telegramPosted = z.object({ chat: group, message_id: positive });
export const telegramUpdates = z
	.array(z.object({ update_id: z.int().nonnegative(), message: z.unknown().optional() }))
	.max(100);
export type TelegramUpdate = z.infer<typeof telegramUpdates>[number];

const incoming = z.object({
	from: author,
	chat: group,
	sender_chat: z.unknown().optional(),
	message_id: positive,
	message_thread_id: positive.optional(),
	text: z.string().min(1).max(4096),
	entities: z
		.array(z.object({ type: z.string(), offset: z.int().nonnegative(), length: positive }))
		.optional(),
	reply_to_message: z.object({ from: author.optional() }).optional()
});
const digits = /^(?:[1-9][0-9]*)$/;
const negative = /^-[1-9][0-9]*$/;
export const telegramGroupId = z
	.string()
	.regex(negative)
	.refine((id) => Number.isSafeInteger(Number(id)));
export const telegramBinding = z.object({
	botId: z
		.string()
		.regex(digits)
		.refine((id) => Number.isSafeInteger(Number(id))),
	botUsername: username,
	installationId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/),
	channels: z.array(telegramGroupId).min(1)
});

export function telegramEvent(
	update: TelegramUpdate,
	bot: { botId: string; botUsername: string }
): PlatformEvent | undefined {
	const parsed = incoming.safeParse(update.message);
	if (!parsed.success) return undefined;
	const message = parsed.data;
	if (message.from.is_bot || message.sender_chat !== undefined) return undefined;
	const address = `/agent@${bot.botUsername.toLowerCase()}`;
	const command = addressedCommand(message, address);
	if (!command && !repliesToBot(message, bot.botId)) return undefined;
	const text = (command ? message.text.slice(address.length) : message.text).trim();
	if (!text) return undefined;
	return {
		id: String(update.update_id),
		channelId: String(message.chat.id),
		senderId: String(message.from.id),
		messageId: String(message.message_id),
		threadId: message.message_thread_id ? String(message.message_thread_id) : undefined,
		text
	};
}

function repliesToBot(message: z.infer<typeof incoming>, botId: string): boolean {
	const parent = message.reply_to_message?.from;
	return parent?.is_bot === true && String(parent.id) === botId;
}

function addressedCommand(message: z.infer<typeof incoming>, address: string): boolean {
	const command = message.entities?.some(
		({ type, offset, length }) =>
			type === 'bot_command' && offset === 0 && length === address.length
	);
	return Boolean(
		command &&
		message.text.slice(0, address.length).toLowerCase() === address &&
		/^(?:\s|$)/u.test(message.text.slice(address.length))
	);
}

export function telegramReplyBody(message: PlatformMessage): Record<string, unknown> | undefined {
	const { channelId, text, threadId, replyToMessageId, blocks } = message;
	if (!telegramGroupId.safeParse(channelId).success || !text.trim() || text.length > 4096 || blocks)
		return undefined;
	if (
		![threadId, replyToMessageId].every(
			(id) => id === undefined || (digits.test(id) && Number.isSafeInteger(Number(id)))
		)
	)
		return undefined;
	return {
		chat_id: Number(channelId),
		text,
		...(threadId ? { message_thread_id: Number(threadId) } : {}),
		...(replyToMessageId ? { reply_parameters: { message_id: Number(replyToMessageId) } } : {})
	};
}

export function telegramAudit(
	binding: { installationId: string; botId: string },
	detail: PlatformAuditDetail,
	audit: (event: PlatformAuditEvent) => Promise<void>
): Promise<void> {
	const { installationId, botId } = binding;
	return audit({
		...detail,
		platform: 'telegram',
		installationId,
		workspaceId: installationId,
		botId,
		timestampMs: Date.now()
	});
}
