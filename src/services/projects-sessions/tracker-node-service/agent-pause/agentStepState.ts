// @harness-uid u_gvqtr5mdwv
import type { AgentCli, AgentStep, TranscriptBlock, TranscriptLine } from './agentPause.types';

/**
 * Where the newest step of a conversation record stands. A half-written or unreadable last line,
 * or a record with no step at all, gives undefined.
 */
export function agentStepState(cli: AgentCli, lines: readonly string[]): AgentStep | undefined {
	const records = lines.filter((line) => line.trim()).map(parseLine);
	if (records.length && records.at(-1) === undefined) return undefined;
	const known = records.filter((record): record is TranscriptLine => Boolean(record));
	return cli === 'claude' ? claudeStep(known) : codexStep(known);
}

function parseLine(line: string): TranscriptLine | undefined {
	try {
		return JSON.parse(line) as TranscriptLine;
	} catch {
		return undefined;
	}
}

function blocks({ message }: TranscriptLine): TranscriptBlock[] {
	const content = message?.content;
	if (typeof content === 'string') return [{ type: 'text', text: content }];
	return content ?? [];
}

function claudeStep(records: readonly TranscriptLine[]): AgentStep | undefined {
	const turns = records.filter(
		({ type, isSidechain, isMeta, message }) =>
			(type === 'user' || type === 'assistant') && message && !isSidechain && !isMeta
	);
	const last = turns.at(-1);
	if (!last) return undefined;
	const open = new Set<string>();
	for (const block of turns.flatMap(blocks)) {
		if (block.type === 'tool_use' && block.id) open.add(block.id);
		if (block.type === 'tool_result' && block.tool_use_id) open.delete(block.tool_use_id);
	}
	const state = open.size ? 'tool-running' : claudeState(last);
	return step(state, last, `${last.uuid}:${turns.length}`);
}

function claudeState(last: TranscriptLine): AgentStep['state'] {
	const content = blocks(last);
	if (last.type === 'assistant') {
		const said = content.some(({ type }) => type === 'text');
		return said && last.message?.stop_reason === 'end_turn' ? 'ended' : 'generating';
	}
	if (content.some(({ type }) => type === 'tool_result')) return 'boundary';
	const stopped = content.some(({ text }) => text?.startsWith('[Request interrupted by user'));
	return stopped ? 'ended' : 'generating';
}

const turnEvents = new Set(['task_started', 'task_complete', 'turn_aborted']);

/** Codex writes its own notes to the model as messages, also after a turn was stopped. */
function isCodexStep({ type, payload }: TranscriptLine): boolean {
	if (type === 'event_msg') return turnEvents.has(payload?.type ?? '');
	if (type !== 'response_item') return false;
	return payload?.type !== 'message' || payload.role === 'assistant';
}

/** Calls of the current turn that have no output yet. A new or ended turn leaves none. */
function openCalls(steps: readonly TranscriptLine[]): number {
	const open = new Set<string>();
	for (const { type, payload } of steps) {
		if (type === 'event_msg') open.clear();
		if (!payload?.call_id) continue;
		if (payload.type?.endsWith('_output')) open.delete(payload.call_id);
		else if (payload.type?.endsWith('_call')) open.add(payload.call_id);
	}
	return open.size;
}

function codexStep(records: readonly TranscriptLine[]): AgentStep | undefined {
	const steps = records.filter(isCodexStep);
	const last = steps.at(-1);
	if (!last) return undefined;
	const kind = last.payload?.type ?? '';
	let state: AgentStep['state'] = 'generating';
	if (kind === 'task_complete' || kind === 'turn_aborted') state = 'ended';
	else if (openCalls(steps)) state = 'tool-running';
	else if (kind.endsWith('_output')) state = 'boundary';
	return step(state, last, `${last.timestamp}:${kind}:${steps.length}`);
}

function step(
	state: AgentStep['state'],
	last: TranscriptLine,
	stamp: string
): AgentStep | undefined {
	const at = Date.parse(last.timestamp ?? '');
	return Number.isFinite(at) ? { state, at, stamp } : undefined;
}
