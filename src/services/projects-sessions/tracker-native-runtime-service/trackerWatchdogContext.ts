// @harness-uid u_bl6xl2h4a3
import { constants } from 'node:fs';
import { open, readdir, stat as statPath } from 'node:fs/promises';
import { join } from 'node:path';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { transcriptFiles } from './trackerTranscriptScan';
import { lastWakeupAt } from './trackerWakeupRecord';

const headerBytes = 128 * 1024;
const tailBytes = 512 * 1024;
export const trackerContextCheckpointPrefix = 'stopped: watchdog context handoff; resume from:';
import type { TrackerContextSample, TrackerTranscriptRecord } from './trackerWatchdogContext.types';

export function isContextCheckpoint(text: string): boolean {
	const prefix = /^stopped: watchdog context handoff(?: \([^()\r\n]{1,60}\))?; resume from:/i;
	const match = prefix.exec(text);
	return Boolean(match && text.slice(match[0].length).trim().length > 8);
}

export async function sampleTrackerContexts(
	panes: readonly WatchdogPane[],
	roots: readonly string[],
	signal: AbortSignal,
	brain?: string
): Promise<WatchdogPane[]> {
	const candidates = panes.filter(
		({ live, cwd, contextTokens }) => live && cwd && contextTokens === undefined
	);
	if (!roots.length || !candidates.length) return [...panes];
	const activeSince = Math.min(...candidates.map(({ createdAt }) => createdAt - 1000));
	const samples = new Map<string, TrackerContextSample[]>();
	for (const root of new Set(roots)) {
		for await (const file of contextTranscriptFiles(root, brain, activeSince)) {
			signal.throwIfAborted();
			const sample = await contextSample(file, activeSince, candidates);
			if (sample) {
				const rows = samples.get(sample.cwd) ?? [];
				rows.push(sample);
				samples.set(sample.cwd, rows);
			}
		}
	}
	return panes.map((pane) => withContext(pane, samples));
}

async function* contextTranscriptFiles(root: string, brain?: string, activeSince?: number) {
	// The managed Gemini root has fixed transcript paths, never UUID rollouts.
	if (root !== brain) yield* transcriptFiles(root, 0, activeSince);
	else
		for (const entry of await readdir(root).catch(() => [] as string[]))
			yield join(root, entry, '.system_generated', 'logs', 'transcript.jsonl');
}

function withContext(
	pane: WatchdogPane,
	samples: ReadonlyMap<string, TrackerContextSample[]>
): WatchdogPane {
	if (!pane.cwd || pane.contextTokens !== undefined) return pane;
	const since = (pane.contextSince ?? pane.createdAt) - 1000;
	const matching = samples.get(pane.cwd)?.filter(({ started }) => started >= since);
	// A directory may be used by two interactive sessions. Do not attribute either to the pane.
	if (matching?.length !== 1) return pane;
	const { tokens, wakeupAt, model, effort } = matching[0];
	return {
		...pane,
		contextTokens: tokens,
		wakeupAt,
		model: model ?? pane.model,
		effort: effort ?? pane.effort
	};
}

async function contextSample(
	path: string,
	activeSince: number,
	panes: readonly WatchdogPane[]
): Promise<TrackerContextSample | undefined> {
	const precheck = await statPath(path).catch(() => undefined);
	if (!precheck?.isFile() || precheck.mtimeMs < activeSince) return undefined;
	const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
	const file = await open(path, flags).catch(() => undefined);
	if (!file) return undefined;
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.mtimeMs < activeSince) return undefined;
		const head = transcriptIdentity(await readLines(file, 0, headerBytes));
		if (
			!head ||
			!panes.some(({ cwd, createdAt }) => cwd === head.cwd && head.started >= createdAt - 1000)
		)
			return undefined;
		const lines = await readLines(file, Math.max(0, stat.size - tailBytes), tailBytes);
		const tokens = lastContextTokens(lines);
		return { ...head, tokens, wakeupAt: lastWakeupAt(lines), ...lastProviderSelection(lines) };
	} finally {
		await file.close();
	}
}

async function readLines(file: Awaited<ReturnType<typeof open>>, offset: number, length: number) {
	const bytes = Buffer.alloc(length);
	try {
		const { bytesRead } = await file.read(bytes, 0, length, offset);
		const lines = bytes.subarray(0, bytesRead).toString('utf8').split('\n');
		return offset ? lines.slice(1) : lines;
	} finally {
		bytes.fill(0);
	}
}

function transcriptIdentity(lines: readonly string[]) {
	for (const line of lines) {
		const row = record(line);
		const agy = agyIdentity(row);
		if (agy) return agy;
		const payload = row.type === 'session_meta' ? object(row.payload) : row;
		const { cwd, timestamp } = payload;
		const started = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
		if (typeof cwd === 'string' && Number.isFinite(started)) return { cwd, started };
	}
	return undefined;
}

function agyIdentity(row: TrackerTranscriptRecord) {
	if (row.type !== 'USER_INPUT' || typeof row.content !== 'string') return undefined;
	const match = /Read your brief at ([^"\r\n]+)\/brief\.md/.exec(row.content);
	const started = typeof row.created_at === 'string' ? Date.parse(row.created_at) : NaN;
	return match && Number.isFinite(started) ? { cwd: `${match[1]}/worktree`, started } : undefined;
}

function lastProviderSelection(lines: readonly string[]) {
	for (let index = lines.length - 1; index >= 0; index--) {
		const line = lines[index];
		if (!line.includes('"model"')) continue;
		const selection = rowProviderSelection(record(line));
		if (selection) return selection;
	}
	return undefined;
}

function rowProviderSelection(row: TrackerTranscriptRecord) {
	if (row.type === 'PLANNER_RESPONSE') {
		if (typeof row.model !== 'string' || !/^gemini-[a-z0-9._-]{1,72}$/.test(row.model))
			return undefined;
		return { model: row.model, effort: sampledEffort(row.model.split('-').at(-1)) };
	}
	if (row.type !== 'turn_context' && row.type !== 'assistant') return undefined;
	const source = row.type === 'turn_context' ? object(row.payload) : object(row.message);
	const { model, effort = source.reasoning_effort } = source;
	if (typeof model !== 'string' || !/^(?:gpt|claude|gemini)-[a-z0-9._-]{1,72}$/.test(model))
		return undefined;
	return { model, effort: sampledEffort(effort) };
}

function sampledEffort(effort: unknown) {
	return typeof effort === 'string' && /^(?:low|medium|high|xhigh|max|ultra)$/.test(effort)
		? effort
		: undefined;
}

function lastContextTokens(lines: readonly string[]) {
	for (let index = lines.length - 1; index >= 0; index--) {
		// Claude records no usage until its next reply, so the compaction itself is the reading.
		const compacted = compactedTokens(lines[index]);
		if (compacted !== undefined) return compacted;
		const tokens = contextTokens(lines[index]);
		if (tokens > 0) return tokens;
	}
	return 0;
}

function compactedTokens(line: string): number | undefined {
	if (!line.includes('"compact_boundary"')) return undefined;
	const row = record(line);
	if (row.type !== 'system' || row.subtype !== 'compact_boundary') return undefined;
	return count(object(row.compactMetadata).postTokens);
}

function contextTokens(line: string): number {
	if (
		!line.includes('"token_count"') &&
		!line.includes('"usage"') &&
		!line.includes('"PLANNER_RESPONSE"')
	)
		return 0;
	const row = record(line);
	if (row.type === 'PLANNER_RESPONSE')
		return count(row.input_tokens) + count(row.cache_read_tokens);
	const payload = object(row.payload);
	if (row.type === 'event_msg' && payload.type === 'token_count') {
		return count(object(object(payload.info).last_token_usage).input_tokens);
	}
	if (row.type !== 'assistant') return 0;
	const usage = object(object(row.message).usage);
	return (
		count(usage.input_tokens) +
		count(usage.cache_read_input_tokens) +
		count(usage.cache_creation_input_tokens)
	);
}

function count(value: unknown): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function record(line: string): TrackerTranscriptRecord {
	try {
		return object(JSON.parse(line) as unknown);
	} catch {
		return {};
	}
}

function object(value: unknown): TrackerTranscriptRecord {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as TrackerTranscriptRecord)
		: {};
}
