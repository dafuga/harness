// @harness-uid u_lyyioxzixw
import { z } from 'zod';
import { claudeUnattendedResume } from '../../utils/projects-sessions/claudeUnattendedResume';
import { StructuredChatSessionAdapter, providerFailure } from './StructuredChatSessionAdapter';
import type { ClaudeChatSessionAdapterConfig } from './ClaudeChatSessionAdapter.types';
import type { ChatInvocation } from './StructuredChatSessionAdapter.types';

const block = z.object({
	type: z.string(),
	name: z.string().optional(),
	text: z.string().optional()
});
const frame = z.object({
	type: z.string(),
	subtype: z.string().optional(),
	session_id: z.string().optional(),
	is_error: z.boolean().optional(),
	result: z.string().optional(),
	error: z.string().optional(),
	errors: z.array(z.string()).optional(),
	message: z.object({ content: z.union([z.array(block), z.string()]) }).optional(),
	event: z
		.object({
			type: z.string(),
			index: z.number().optional(),
			content_block: block.optional(),
			delta: block.optional()
		})
		.optional()
});

function stream(
	event: NonNullable<z.infer<typeof frame>['event']>,
	tools: Map<number, string>,
	emit: Parameters<ChatInvocation['receive']>[1]
) {
	const { type, delta } = event;
	if (type === 'content_block_delta' && delta?.type === 'text_delta' && delta.text) {
		emit({ type: 'text', text: delta.text });
		return true;
	}
	toolEvent(event, tools, emit);
	return false;
}

function toolEvent(
	event: NonNullable<z.infer<typeof frame>['event']>,
	tools: Map<number, string>,
	emit: Parameters<ChatInvocation['receive']>[1]
) {
	const { type, index = 0, content_block: content } = event;
	if (type === 'content_block_start' && content?.type === 'tool_use' && content.name) {
		tools.set(index, content.name);
		emit({ type: 'tool', name: content.name, active: true });
	}
	if (type === 'content_block_stop' && tools.has(index)) {
		emit({ type: 'tool', name: tools.get(index)!, active: false });
		tools.delete(index);
	}
}

function resultText(data: z.infer<typeof frame>, id: string) {
	if (data.is_error || data.subtype !== 'success')
		throw providerFailure(data.errors?.join(' ') ?? data.result ?? '');
	if (data.session_id !== id || !data.result) throw Error();
	return data.result;
}

function snapshot(data: z.infer<typeof frame>, emit: Parameters<ChatInvocation['receive']>[1]) {
	const content = data.message?.content;
	if (!Array.isArray(content)) return;
	for (const part of content) {
		if (part.type === 'text' && part.text) emit({ type: 'text', text: part.text });
	}
}

function output() {
	const tools = new Map<number, string>();
	let partial = false;
	return (data: z.infer<typeof frame>, emit: Parameters<ChatInvocation['receive']>[1]) => {
		if (data.type === 'stream_event' && data.event) {
			partial = stream(data.event, tools, emit) || partial;
		} else if (data.type === 'assistant') {
			if (!partial) snapshot(data, emit);
			partial = false;
		}
	};
}

function claudeTurn(
	config: ClaudeChatSessionAdapterConfig,
	text: string,
	resume?: string
): ChatInvocation {
	const id = resume ?? config.sessionId;
	const args = [
		'--print',
		'--verbose',
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		'--include-partial-messages',
		'--model',
		config.model,
		'--effort',
		config.effort,
		resume ? '--resume' : '--session-id',
		id
	];
	const update = output();
	let result: string | undefined;
	return {
		child: config.spawn('claude', args, claudeUnattendedResume()),
		input: JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n',
		receive(raw, emit) {
			const data = frame.parse(raw);
			if (result !== undefined || (data.session_id !== undefined && data.session_id !== id))
				throw Error();
			if (data.error) throw providerFailure(data.error);
			if (data.type === 'result') result = resultText(data, id);
			else update(data, emit);
		},
		reply() {
			if (!result) throw Error();
			return { id, text: result };
		}
	};
}

export class ClaudeChatSessionAdapter extends StructuredChatSessionAdapter {
	constructor(config: ClaudeChatSessionAdapterConfig) {
		z.string().uuid().parse(config.sessionId);
		super(config, (text, resume) => claudeTurn(config, text, resume));
	}
}
