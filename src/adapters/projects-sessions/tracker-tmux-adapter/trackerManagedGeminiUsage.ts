// @harness-uid u_t4qzkuyudv
import { constants, type Stats } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerReceiptUsage } from '../../../services/agents-providers/TrackerDispatcherService.types';
import type { TrackerHostLaunchPort } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { trackerManagedToken } from './trackerManagedLaunchReceipt';

const maxTranscriptBytes = 256 * 1024 * 1024;
const chunkBytes = 64 * 1024;
const headerBytes = 64 * 1024;

/** Read token counters from the agy brain transcript bound to the native Gemini attempt. */
export function trackerManagedGeminiUsage(
	brainRoot: string = join(homedir(), '.gemini', 'antigravity-cli', 'brain')
): NonNullable<TrackerHostLaunchPort['readUsage']> {
	return async (run, signal) => {
		const attempt = trackerManagedToken(run.node, attemptKey(run));
		if (run.cli !== 'gemini' || run.started_at === null || run.session_id !== attempt)
			return undefined;
		return findAttemptUsage(brainRoot, attempt, run.started_at, signal);
	};
}

async function findAttemptUsage(
	brainRoot: string,
	attempt: string,
	startedAt: number,
	signal: AbortSignal
): Promise<TrackerReceiptUsage | undefined> {
	const entries = await readdir(brainRoot).catch(() => [] as string[]);
	for (const entry of entries) {
		signal.throwIfAborted();
		const path = join(brainRoot, entry, '.system_generated', 'logs', 'transcript.jsonl');
		const usage = await readTranscriptUsage(path, attempt, startedAt);
		if (usage) return usage;
	}
	return undefined;
}

async function readTranscriptUsage(
	path: string,
	attempt: string,
	startedAt: number
): Promise<TrackerReceiptUsage | undefined> {
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
	).catch(() => undefined);
	if (!file) return undefined;
	try {
		const stat = await file.stat();
		if (!isOwnedRecentFile(stat, startedAt)) return undefined;
		if (!(await matchesAttemptHeader(file, attempt, startedAt))) return undefined;
		return await sumPlannerUsage(file);
	} finally {
		await file.close();
	}
}

function isOwnedRecentFile(stat: Stats, startedAt: number): boolean {
	return (
		stat.isFile() &&
		stat.uid === process.getuid?.() &&
		stat.size > 0 &&
		stat.size <= maxTranscriptBytes &&
		stat.mtimeMs >= startedAt - 1000
	);
}

async function matchesAttemptHeader(
	file: FileHandle,
	attempt: string,
	startedAt: number
): Promise<boolean> {
	const buffer = Buffer.alloc(headerBytes);
	const { bytesRead } = await file.read(buffer, 0, headerBytes, 0);
	const text = buffer.subarray(0, bytesRead).toString('utf8');
	// Macs keep attempts under tracker-native/attempts, a Linux service user under tracker/managed.
	const marker = new RegExp(`(?:attempts|managed)/${attempt}/brief\\.md`);
	for (const line of text.split('\n')) {
		if (!marker.test(line)) continue;
		const row = parseJsonLine(line);
		if (row?.type !== 'USER_INPUT' || typeof row.content !== 'string') continue;
		if (!marker.test(row.content)) continue;
		const createdAt = typeof row.created_at === 'string' ? Date.parse(row.created_at) : NaN;
		return !Number.isFinite(createdAt) || createdAt >= startedAt - 60_000;
	}
	return false;
}

async function sumPlannerUsage(file: FileHandle): Promise<TrackerReceiptUsage | undefined> {
	let input = 0;
	let cacheRead = 0;
	let output = 0;
	await readLinesFromStart(file, (line) => {
		if (!line.includes('"PLANNER_RESPONSE"')) return;
		const row = parseJsonLine(line);
		if (row?.type !== 'PLANNER_RESPONSE') return;
		input += safeCount(row.input_tokens);
		cacheRead += safeCount(row.cache_read_tokens);
		output += safeCount(row.output_tokens);
	});
	if (input + cacheRead + output === 0) return undefined;
	return {
		input_tokens: input,
		cache_read_tokens: cacheRead,
		cache_write_tokens: 0,
		output_tokens: output
	};
}

/** Bun 1.2.18, which builds the installed Tracker, has no FileHandle.readLines. */
async function readLinesFromStart(file: FileHandle, receive: (line: string) => void) {
	const buffer = Buffer.alloc(chunkBytes);
	const decoder = new StringDecoder('utf8');
	let offset = 0;
	let partial = '';
	for (;;) {
		const { bytesRead } = await file.read(buffer, 0, chunkBytes, offset);
		if (!bytesRead) break;
		offset += bytesRead;
		const lines = decoder.write(buffer.subarray(0, bytesRead)).split('\n');
		lines[0] = partial + lines[0];
		partial = lines.pop() ?? '';
		for (const line of lines) receive(line);
	}
	partial += decoder.end();
	if (partial) receive(partial);
}

function safeCount(value: unknown): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function parseJsonLine(line: string): Record<string, unknown> | undefined {
	try {
		const parsed = JSON.parse(line);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}
