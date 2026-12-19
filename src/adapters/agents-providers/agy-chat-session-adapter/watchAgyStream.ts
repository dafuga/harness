// @harness-uid u_322ulp4h7j
import { z } from 'zod';
import type { EventEmitter } from 'node:events';
import type { AgyProcess, ModelChatError, AgyEvent } from '../AgyChatSessionAdapter.types';

// Validate the fields we consume. Never forward tool arguments, diagnostics or usage as text.
export const conversation = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
const step = z.object({
	conversation_id: conversation,
	step_index: z.number().int().nonnegative(),
	state: z.enum(['ACTIVE', 'DONE']),
	step_type: z.enum(['user_input', 'agent_response', 'tool', 'checkpoint']),
	text_delta: z.string().optional(),
	tool_name: z.string().min(1).optional()
});
const frame = z.discriminatedUnion('event', [
	z.object({ event: z.literal('init'), conversation_id: conversation, init: z.object({}) }),
	z.object({ event: z.literal('step_update'), step_update: step }),
	z.object({
		event: z.literal('result'),
		result: z.object({
			conversation_id: z.union([conversation, z.literal('')]),
			status: z.enum([
				'SUCCESS',
				'ERROR',
				'CANCELED',
				'INTERRUPTED',
				'INVALID',
				'WAITING',
				'RUNNING'
			]),
			response: z.string(),
			error: z.string().optional()
		})
	})
]);

function delta(data: z.infer<typeof step>): AgyEvent | undefined {
	if (data.step_type === 'tool') {
		if (!data.tool_name) throw Error('Missing tool name');
		return { type: 'tool', name: data.tool_name, active: data.state === 'ACTIVE' };
	}
	if (data.step_type === 'agent_response' && data.text_delta)
		return { type: 'text', text: data.text_delta };
	return undefined;
}

function parseResult(
	result: Extract<z.infer<typeof frame>, { event: 'result' }>['result'],
	id: string | undefined,
	accept: (event: AgyEvent) => void,
	fail: (error: ModelChatError) => void
): void {
	const { status, error, conversation_id, response } = result;
	if (id && conversation_id && conversation_id !== id) throw Error('Conversation changed');
	if (status !== 'SUCCESS')
		fail(Object.assign(new Error(error ?? status), { code: 'provider' as const, status }));
	else if (!id || id !== conversation_id || error) throw Error('Invalid result');
	else accept({ type: 'result', text: response });
}

function decodeStream(
	resume: string | undefined,
	accept: (event: AgyEvent) => void,
	fail: (error: ModelChatError) => void
) {
	let id: string | undefined;
	return (line: string) => {
		const event = frame.parse(JSON.parse(line));
		if (event.event === 'init') {
			if (id || (resume && resume !== event.conversation_id)) throw Error('Invalid init');
			id = event.conversation_id;
			accept({ type: 'init', id });
		} else if (event.event === 'result') parseResult(event.result, id, accept, fail);
		else {
			if (event.step_update.conversation_id !== id) throw Error('Invalid conversation');
			const output = delta(event.step_update);
			if (output) accept(output);
		}
	};
}

/** Wait for close, since an exit event can precede the last stdout bytes. */
export function watchAgyStream(
	child: AgyProcess,
	resume: string | undefined,
	accept: (event: AgyEvent) => void,
	fail: (error: ModelChatError) => void
): void {
	const streams: EventEmitter[] = [child, child.stdin, child.stdout, child.stderr];
	for (const stream of streams)
		stream.on('error', () =>
			fail(Object.assign(new Error('agy process or pipe failed'), { code: 'process' as const }))
		);
	child.on('close', (exitCode: number | null) =>
		fail(Object.assign(new Error('agy closed'), { code: 'exit' as const, exitCode }))
	);
	child.stderr.resume();
	const decode = decodeStream(resume, accept, fail);
	let partial = '';
	child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
		const lines = (partial + chunk).split('\n');
		try {
			if (lines.some((line) => line.length > 8 * 1024 * 1024)) throw Error('Oversize frame');
			partial = lines.pop()!;
			for (const line of lines) decode(line);
		} catch {
			partial = '';
			fail(Object.assign(new Error('Invalid agy stream'), { code: 'protocol' as const }));
		}
	});
}
