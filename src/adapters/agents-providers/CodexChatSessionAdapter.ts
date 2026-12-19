// @harness-uid u_cgcdu7guov
import { z } from 'zod';
import { StructuredChatSessionAdapter, providerFailure } from './StructuredChatSessionAdapter';
import type { CodexChatSessionAdapterConfig } from './CodexChatSessionAdapter.types';
import type { ChatInvocation } from './StructuredChatSessionAdapter.types';

const frame = z.object({
	type: z.string(),
	thread_id: z.string().uuid().optional(),
	message: z.string().optional(),
	error: z.object({ message: z.string() }).optional(),
	item: z.object({ type: z.string(), text: z.string().optional() }).optional()
});
const tools = new Set([
	'command_execution',
	'file_change',
	'mcp_tool_call',
	'web_search',
	'collab_tool_call'
]);

function decode(raw: unknown) {
	const data = frame.parse(raw);
	if (data.type === 'error' || data.type === 'turn.failed')
		throw providerFailure(data.error?.message ?? data.message ?? '');
	return data;
}

function update(
	{ item, type }: z.infer<typeof frame>,
	emit: Parameters<ChatInvocation['receive']>[1],
	answer: string
) {
	if (!item) return answer;
	if (type === 'item.completed' && item.type === 'agent_message' && item.text) {
		answer = item.text;
		emit({ type: 'text', text: answer });
	} else if (tools.has(item.type) && (type === 'item.started' || type === 'item.completed')) {
		emit({ type: 'tool', name: item.type, active: type === 'item.started' });
	}
	return answer;
}

function codexTurn(
	config: CodexChatSessionAdapterConfig,
	text: string,
	resume?: string
): ChatInvocation {
	const args = [
		'exec',
		...(resume ? ['resume'] : []),
		'--json',
		'--model',
		config.model,
		'-c',
		'model_reasoning_effort=' + JSON.stringify(config.effort),
		...(resume ? [resume] : []),
		'-'
	];
	let id: string | undefined,
		answer = '',
		complete = false;
	return {
		child: config.spawn('codex', args, {}),
		input: text,
		receive(raw, emit) {
			const data = decode(raw);
			const { type, thread_id } = data;
			if (complete) throw Error();
			if (type === 'thread.started') {
				if (id || !thread_id || (resume && resume !== thread_id)) throw Error();
				id = thread_id;
				return;
			}
			if (!id) throw Error();
			if (type === 'turn.completed') complete = true;
			answer = update(data, emit, answer);
		},
		reply() {
			if (!id || !complete || !answer) throw Error();
			return { id, text: answer };
		}
	};
}
export class CodexChatSessionAdapter extends StructuredChatSessionAdapter {
	constructor(config: CodexChatSessionAdapterConfig) {
		super(config, (text, resume) => codexTurn(config, text, resume));
	}
}
