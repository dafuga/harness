// @harness-uid u_hhs647tr36
import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { trackerClaudeSessionId } from '../../../utils/projects-sessions/trackerClaudeSessionId';
import { trackerClaudeTokenUsage } from '../../../utils/agents-providers/trackerClaudeTokenUsage';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerManagedToken } from './trackerManagedLaunchReceipt';
import type { TrackerHostLaunchPort } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerUsageCache, TrackerUsageLine } from './trackerManagedClaudeUsage.types';

const transcriptBytes = 256 * 1024 * 1024;
const chunkBytes = 64 * 1024;

/** Read token counters from the transcripts of the attempt's own Claude session id. */
export function trackerManagedClaudeUsage(
	projects: string
): NonNullable<TrackerHostLaunchPort['readUsage']> {
	const cache: TrackerUsageCache = new Map();
	return async (run, signal) => {
		const attempt = trackerManagedToken(run.node, attemptKey(run));
		const session = trackerClaudeSessionId(attempt);
		if (run.cli !== 'claude' || run.session_id !== attempt || !session) return undefined;
		const lines: string[] = [];
		for (const path of await sessionTranscripts(projects, { session, attempt })) {
			signal.throwIfAborted();
			// A resumed conversation starts as a copy of the crashed one, billed to that run.
			for (const { at, line } of await usageLines(path, cache))
				if (!(at < run.queued_at)) lines.push(line);
		}
		return trackerClaudeTokenUsage(lines);
	};
}

/** The main transcript and any subagent transcripts. The directory name follows the cwd. */
async function sessionTranscripts(
	projects: string,
	{ session, attempt }: { session: string; attempt: string }
): Promise<string[]> {
	const paths: string[] = [];
	const all = await readdir(projects).catch(() => [] as string[]);
	// A worktree launch's directory carries the attempt token; only ops launches need the full scan.
	const own = all.filter((name) => name.includes(attempt));
	for (const project of own.length ? own : all) {
		const directory = join(projects, project);
		const names = await readdir(directory).catch(() => [] as string[]);
		if (names.includes(`${session}.jsonl`)) paths.push(join(directory, `${session}.jsonl`));
		if (!names.includes(session)) continue;
		const agents = join(directory, session, 'subagents');
		for (const name of await readdir(agents).catch(() => []))
			if (name.endsWith('.jsonl')) paths.push(join(agents, name));
	}
	return paths;
}

/** Only lines carrying usage are kept, and an unchanged file is not read again. */
async function usageLines(path: string, cache: TrackerUsageCache) {
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
	).catch(() => undefined);
	if (!file) return [];
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.size > transcriptBytes) return [];
		const stamp = `${stat.size}:${stat.mtimeMs}`;
		const known = cache.get(path);
		if (known?.stamp === stamp) return known.lines;
		const lines: TrackerUsageLine[] = [];
		await readLines(file, (line) => {
			if (line.includes('"usage"')) lines.push(usageOnly(line));
		});
		cache.set(path, { stamp, lines });
		return lines;
	} finally {
		await file.close();
	}
}

/** Bun 1.2.18, which builds the installed Tracker, has no FileHandle.readLines. */
async function readLines(file: FileHandle, receive: (line: string) => void) {
	const buffer = Buffer.alloc(chunkBytes);
	const decoder = new StringDecoder('utf8');
	let partial = '';
	for (;;) {
		const { bytesRead } = await file.read(buffer, 0, chunkBytes, null);
		if (!bytesRead) break;
		const lines = decoder.write(buffer.subarray(0, bytesRead)).split('\n');
		lines[0] = partial + lines[0];
		partial = lines.pop() ?? '';
		for (const line of lines) receive(line);
	}
	partial += decoder.end();
	if (partial) receive(partial);
}

/** Drop message text before anything is held in memory. */
function usageOnly(line: string): TrackerUsageLine {
	try {
		const { message, timestamp } = JSON.parse(line);
		const { id, model, usage } = message ?? {};
		return { at: Date.parse(timestamp), line: JSON.stringify({ id, model, usage }) };
	} catch {
		return { at: NaN, line: '' };
	}
}
