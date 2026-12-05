import { z } from 'zod';

const id = z.string().min(1).max(80);
const revision = z.int().positive();
const uuid = z.uuid();
const scope = z.enum(['work', 'personal', 'both']);
const shortList = z.array(z.string().trim().min(1).max(80)).max(24).optional();

export const personalAction = z.discriminatedUnion('action', [
	z.strictObject({ action: z.literal('set-scope'), scope }),
	z.strictObject({
		action: z.literal('create-agent'),
		name: z.string().trim().min(1).max(80),
		scope: z.enum(['work', 'personal']),
		instructions: z.string().trim().max(1000).optional(),
		follows: shortList,
		tools: shortList
	}),
	z.strictObject({
		action: z.literal('add-tool'),
		agentId: id,
		tool: z.string().min(1).max(80),
		readScope: z.enum(['followed', 'all']).optional()
	}),
	z.strictObject({
		action: z.literal('add-channel'),
		agentId: id,
		channel: z.string().min(1).max(80),
		platform: z.enum(['slack', 'telegram', 'messenger']).optional(),
		behavior: z.enum(['mentioned', 'helpful']).optional()
	}),
	z.strictObject({
		action: z.literal('remove-channel'),
		agentId: id,
		channel: z.string().min(1).max(80)
	}),
	z.strictObject({
		action: z.literal('chat-message'),
		agentId: id,
		text: z.string().trim().min(1).max(2000)
	}),
	z.strictObject({
		action: z.literal('draft-edit'),
		id: uuid,
		revision,
		body: z.string().min(1).max(4000)
	}),
	z.strictObject({ action: z.literal('draft-send'), id: uuid, revision }),
	z.strictObject({ action: z.literal('draft-discard'), id: uuid, revision })
]);

export const outgoingAction = z.discriminatedUnion('action', [
	z.strictObject({
		id: uuid,
		revision,
		action: z.literal('edit'),
		message: z.strictObject({ body: z.string().min(1).max(4000) })
	}),
	z.strictObject({ id: uuid, revision, action: z.literal('discard') }),
	z.strictObject({ id: uuid, revision, action: z.literal('send') })
]);
