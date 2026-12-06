// @harness-uid u_fyf7e7kyi5
import { constants } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

// The first prompt follows the provider's instructions, which can be large.
const rolloutHeadBytes = 1024 * 1024;
const rolloutLimit = 4000;
const rolloutName = /^rollout-.+-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.jsonl$/i;

/** The session id when Claude saved a transcript for it, under whichever project directory. */
export async function hasClaudeConversation(
	home: string,
	session: string | undefined
): Promise<string | undefined> {
	if (!session) return undefined;
	const projects = join(home, '.claude', 'projects');
	for (const project of await names(projects)) {
		const found = await stat(join(projects, project, `${session}.jsonl`)).catch(() => undefined);
		if (found?.isFile() && found.size > 0) return session;
	}
	return undefined;
}

/** The first Codex conversation that ran in the checkout and was given the attempt's brief. */
export async function findCodexConversation(
	home: string,
	attempt: { prior: string; worktree: string; since: number }
): Promise<string | undefined> {
	const matches: { id: string; at: string }[] = [];
	for (const path of await rollouts(join(home, '.codex', 'sessions'))) {
		const match = await ownedRollout(path, attempt);
		if (match) matches.push(match);
	}
	return matches.sort((left, right) => left.at.localeCompare(right.at))[0]?.id;
}

/** Newest day first, matching the sessions/YYYY/MM/DD layout. */
async function rollouts(root: string, depth = 3): Promise<string[]> {
	const entries = (await names(root)).sort().reverse();
	if (!depth)
		return entries.filter((name) => rolloutName.test(name)).map((name) => join(root, name));
	const found: string[] = [];
	for (const entry of entries) {
		if (found.length >= rolloutLimit) break;
		found.push(...(await rollouts(join(root, entry), depth - 1)));
	}
	return found;
}

async function ownedRollout(
	path: string,
	{ prior, worktree, since }: { prior: string; worktree: string; since: number }
) {
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
	).catch(() => undefined);
	if (!file) return undefined;
	try {
		const info = await file.stat();
		if (!info.isFile() || info.uid !== process.getuid?.() || info.mtimeMs < since - 60_000)
			return undefined;
		const buffer = Buffer.alloc(Math.min(info.size, rolloutHeadBytes));
		const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
		const head = buffer.toString('utf8', 0, bytesRead);
		if (!head.includes(join(prior, 'brief.md'))) return undefined;
		return rolloutSession(head, { id: rolloutName.exec(path.split('/').at(-1)!)![1], worktree });
	} finally {
		await file.close();
	}
}

function rolloutSession(head: string, { id, worktree }: { id: string; worktree: string }) {
	try {
		const { type, payload } = JSON.parse(head.slice(0, head.indexOf('\n')));
		return type === 'session_meta' && payload.id === id && payload.cwd === worktree
			? { id, at: String(payload.timestamp) }
			: undefined;
	} catch {
		return undefined;
	}
}

function names(directory: string): Promise<string[]> {
	return readdir(directory).catch(() => []);
}
