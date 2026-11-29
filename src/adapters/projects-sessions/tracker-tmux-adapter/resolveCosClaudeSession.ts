// @harness-uid u_nlmjt2zjdj
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cosSessionIdPattern } from '../../../utils/projects-sessions/cosTranscript';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { CosClaudePane, CosClaudeSession } from './resolveCosClaudeSession.types';

const claudeHome = join(homedir(), '.claude');
const noSymlink = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** Follow Claude's live process registry, so a new session in the same pane is visible after /clear. */
export async function resolveCosClaudeSession(
	pane: CosClaudePane,
	signal: AbortSignal,
	root = claudeHome
): Promise<CosClaudeSession | undefined> {
	const pid = Number(/:(\d+):%\d+$/.exec(pane.key)?.[1]);
	if (!pane.live || !Number.isSafeInteger(pid) || pid < 1) return undefined;
	const result = await runTrackerHostCommand('/bin/ps', ['-axo', 'pid=,ppid='], signal);
	if (result.code !== 0) return undefined;
	const sessions = await Promise.all(
		cosProcessTree(result.stdout, pid).map((child) =>
			readCosProcessSession(root, child, pane.createdAt)
		)
	);
	const found = sessions.filter((session) => session !== undefined);
	return found.length === 1 ? found[0] : undefined;
}

export function cosProcessTree(listing: string, root: number): number[] {
	const children = new Map<number, number[]>();
	const live = new Set<number>();
	for (const line of listing.split('\n')) {
		const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
		if (!match) continue;
		const pid = Number(match[1]);
		const parent = Number(match[2]);
		live.add(pid);
		const siblings = children.get(parent) ?? [];
		siblings.push(pid);
		children.set(parent, siblings);
	}
	const found = new Set<number>(live.has(root) ? [root] : []);
	for (const pid of found) {
		for (const child of children.get(pid) ?? []) found.add(child);
	}
	return [...found];
}

export async function readCosProcessSession(root: string, pid: number, paneCreated: number) {
	const file = await open(join(root, 'sessions', `${pid}.json`), noSymlink).catch(() => undefined);
	if (!file) return undefined;
	try {
		const info = await file.stat();
		if (!info.isFile() || info.uid !== process.getuid?.() || info.size > 16384) return undefined;
		return parseCosProcessSession(await file.readFile('utf8'), root, pid, paneCreated);
	} catch {
		return undefined;
	} finally {
		await file.close();
	}
}

function parseCosProcessSession(metadata: string, root: string, pid: number, paneCreated: number) {
	const { sessionId, cwd, startedAt, pid: registeredPid } = JSON.parse(metadata);
	if (
		registeredPid !== pid ||
		typeof sessionId !== 'string' ||
		!cosSessionIdPattern.test(sessionId) ||
		typeof cwd !== 'string' ||
		!cwd.startsWith('/') ||
		typeof startedAt !== 'number' ||
		startedAt < paneCreated
	)
		return undefined;
	const directory = cwd.replace(/[^a-z0-9-]/gi, '-');
	return { id: sessionId, path: join(root, 'projects', directory, `${sessionId}.jsonl`) };
}
