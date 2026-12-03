// @harness-uid u_hlsan67s4i
import { readTrackerWorktreeGit, trackerWorktreeGit } from './trackerWorktreeGit';
import type { TrackerRemoteCache, TrackerRemoteTips } from './trackerWorktreeReclaim.types';

const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

/** True when each commit the checkout used is on a live remote branch or merged into its default. */
export async function trackerWorktreePublished(
	worktree: string,
	{ repo, remotes }: { repo: string; remotes: TrackerRemoteCache },
	signal: AbortSignal
): Promise<boolean> {
	let live = remotes.get(repo);
	if (!live) remotes.set(repo, (live = liveRemoteTips(repo, signal)));
	const tips = await live;
	for (const commit of await usedCommits(worktree, signal))
		if (!(await published(worktree, commit, tips, signal))) return false;
	return true;
}

/** Asks the remotes themselves: a tracking ref outlives a branch deleted on the server. */
async function liveRemoteTips(repo: string, signal: AbortSignal): Promise<TrackerRemoteTips> {
	const heads = new Set<string>();
	const defaults = new Set<string>();
	const names = await readTrackerWorktreeGit(repo, ['remote'], signal);
	for (const remote of names.split('\n').filter(Boolean)) {
		const listed = await trackerWorktreeGit(
			repo,
			['ls-remote', '--', remote, 'HEAD', 'refs/heads/*'],
			signal
		).catch(() => undefined);
		if (listed?.code !== 0) continue;
		for (const line of listed.stdout.split('\n')) {
			const [id, ref] = line.split('\t');
			if (!objectId.test(id)) continue;
			heads.add(id);
			if (ref === 'HEAD') defaults.add(id);
		}
	}
	return { heads: [...heads], defaults: [...defaults] };
}

/** HEAD, plus every branch and detached commit its reflog says the checkout moved between. */
async function usedCommits(worktree: string, signal: AbortSignal): Promise<Set<string>> {
	const read = (args: string[]) => readTrackerWorktreeGit(worktree, args, signal);
	const commits = new Set([(await read(['rev-parse', '--verify', 'HEAD'])).trim()]);
	const reflog = await read(['log', '-g', '--format=%gs', 'HEAD', '--']);
	const names = new Set(
		[...reflog.matchAll(/^checkout: moving from (\S+) to (\S+)$/gm)].flatMap((m) => [m[1], m[2]])
	);
	for (const name of names) {
		const detached = objectId.test(name);
		const found = await trackerWorktreeGit(
			worktree,
			['rev-parse', '--verify', '--quiet', `${detached ? name : `refs/heads/${name}`}^{commit}`],
			signal
		);
		if (found.code !== 0) continue;
		const commit = found.stdout.trim();
		// A detached commit that a local branch holds stays safe after the checkout is gone.
		if (detached && (await read(['for-each-ref', '--contains', commit, 'refs/heads'])).trim())
			continue;
		commits.add(commit);
	}
	return commits;
}

async function published(
	worktree: string,
	commit: string,
	{ heads, defaults }: TrackerRemoteTips,
	signal: AbortSignal
): Promise<boolean> {
	if (!heads.length) return false;
	const input = [commit, ...heads.map((head) => `^${head}`)].join('\n') + '\n';
	const ahead = await readTrackerWorktreeGit(
		worktree,
		['rev-list', '--ignore-missing', '--max-count=1', '--stdin'],
		signal,
		input
	);
	if (!ahead.trim()) return true;
	for (const base of defaults) if (await merged(worktree, commit, base, signal)) return true;
	return false;
}

/** A squash merge: merging the commit into the default branch would change nothing. */
async function merged(worktree: string, commit: string, base: string, signal: AbortSignal) {
	const result = await trackerWorktreeGit(
		worktree,
		['merge-tree', '--write-tree', base, commit],
		signal
	);
	if (result.code !== 0) return false;
	const tree = await readTrackerWorktreeGit(worktree, ['rev-parse', `${base}^{tree}`], signal);
	return result.stdout.split('\n')[0] === tree.trim();
}
