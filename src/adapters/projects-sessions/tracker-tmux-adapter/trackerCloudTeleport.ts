// @harness-uid u_fyf7e7kyi5
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export interface TeleportInit {
	sessionId: string;
	cwd?: string;
}

const teleportHandoffPrefix = 'This session is being continued from another machine';

export function readTeleportedResult(
	init: TeleportInit | undefined,
	cloudSessionId: string,
	{ home, fallbackCwd }: { home: string; fallbackCwd: string }
): string | undefined {
	if (!init) return undefined;
	const slug = (init.cwd ?? fallbackCwd).replace(/[^a-zA-Z0-9]/g, '-');
	const file = join(home, '.claude', 'projects', slug, `${init.sessionId}.jsonl`);
	if (!existsSync(file)) return undefined;
	const raw = readFileSync(file, 'utf8');
	try {
		unlinkSync(file);
	} catch {
		// Ignore cleanup failure on temporary teleport transcript.
	}
	return parseTeleportTranscript(raw, cloudSessionId);
}

interface TranscriptState {
	lastAssistantText?: string;
	completed: boolean;
	sawUsage: boolean;
	usage: Record<string, number>;
}

function parseTeleportTranscript(raw: string, cloudSessionId: string): string | undefined {
	const state: TranscriptState = {
		completed: false,
		sawUsage: false,
		usage: {
			input_tokens: 0,
			output_tokens: 0,
			cache_read_input_tokens: 0,
			cache_creation_input_tokens: 0
		}
	};
	for (const line of raw.split('\n')) {
		const row = parseJsonObject(line);
		if (!row || row.isSidechain === true) continue;
		if (applyTranscriptRow(state, row) === 'stop') break;
	}
	if (!state.completed || !state.lastAssistantText) return undefined;
	return JSON.stringify({
		type: 'result',
		subtype: 'success',
		is_error: false,
		session_id: cloudSessionId,
		result: state.lastAssistantText,
		...(state.sawUsage && { usage: state.usage })
	});
}

function applyTranscriptRow(
	state: TranscriptState,
	row: Record<string, unknown>
): 'stop' | undefined {
	const msg = asObject(row.message);
	if (row.type === 'user') return applyUserRow(state, msg);
	if (row.type === 'assistant' && msg) return applyAssistantRow(state, msg);
	if (isCompletedStopHook(row) && state.lastAssistantText) state.completed = true;
	return undefined;
}

function applyUserRow(
	state: TranscriptState,
	msg: Record<string, unknown> | undefined
): 'stop' | undefined {
	if (typeof msg?.content === 'string' && msg.content.startsWith(teleportHandoffPrefix))
		return 'stop';
	state.completed = false;
	return undefined;
}

function applyAssistantRow(state: TranscriptState, msg: Record<string, unknown>): undefined {
	state.sawUsage = addTranscriptUsage(state.usage, asObject(msg.usage)) || state.sawUsage;
	const text = assistantMessageText(msg);
	if (text) state.lastAssistantText = text;
	state.completed = msg.stop_reason === 'end_turn' && Boolean(state.lastAssistantText);
	return undefined;
}

function isCompletedStopHook(row: Record<string, unknown>): boolean {
	return (
		row.type === 'system' &&
		row.subtype === 'stop_hook_summary' &&
		row.preventedContinuation !== true
	);
}

function addTranscriptUsage(
	target: Record<string, number>,
	raw: Record<string, unknown> | undefined
): boolean {
	if (!raw) return false;
	let added = false;
	for (const key of Object.keys(target)) {
		const value = raw[key];
		if (typeof value === 'number' && Number.isFinite(value)) {
			target[key] += value;
			added = true;
		}
	}
	return added;
}

function assistantMessageText(msg: Record<string, unknown>): string {
	const content = Array.isArray(msg.content) ? msg.content : [];
	return content
		.map((part) => asObject(part))
		.filter(
			(part): part is Record<string, unknown> =>
				part?.type === 'text' && typeof part.text === 'string'
		)
		.map((part) => String(part.text))
		.join('\n')
		.trim();
}

export function parseJsonObject(line: string): Record<string, unknown> | undefined {
	const trimmed = line.trim();
	if (!trimmed.startsWith('{')) return undefined;
	try {
		return asObject(JSON.parse(trimmed));
	} catch {
		return undefined;
	}
}

function asObject(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}
