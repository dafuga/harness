// @harness-uid u_rblaovqgl5
import { existsSync, lstatSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';
import { checkTrackerManagedReceipt, trackerManagedToken } from './trackerManagedLaunchReceipt';
import { probeManagedTmuxSession, trackerSocket } from './trackerManagedWorkerProcess';
import { inspectTrackerWorktree, trackerWorktreeOwner } from './trackerWorktreeInspection';
import { trackerWorktreeGit } from './trackerWorktreeGit';
import type {
	TrackerWorktreeReclaimTarget,
	TrackerWorktreeSession
} from './trackerWorktreeReclaim.types';

const launcherFiles = new Set([
	'brief.md',
	'exit',
	'guest-auth.json',
	'launch.sh',
	'receipt.json',
	'started',
	'startup-error',
	'tracker-client.json',
	'working-directory'
]);

/** Attempt directories that still hold a checkout, in a stable order. */
export function trackerAttemptCheckouts(stateDirectory: string): string[] {
	if (!existsSync(stateDirectory)) return [];
	return readdirSync(stateDirectory)
		.filter((name) => /^[a-f0-9]{64}$/.test(name))
		.filter((name) => existsSync(join(stateDirectory, name, 'worktree')))
		.sort();
}

/** The reservation an attempt directory was made for, verified against its own name. */
export function readTrackerAttemptReceipt(
	stateDirectory: string,
	token: string,
	node: string
): TrackerManagedReceipt | undefined {
	const path = join(stateDirectory, token);
	try {
		const { key } = JSON.parse(readFileSync(join(path, 'receipt.json'), 'utf8')) as {
			key: string;
		};
		if (trackerManagedToken(node, key) !== token) return undefined;
		return checkTrackerManagedReceipt(path, node, key);
	} catch {
		return undefined;
	}
}

/**
 * Remove one finished attempt and its checkout. Returns why it was kept, or
 * null once removed. Git is never forced, so it also refuses a locked or newly changed checkout.
 */
export async function reclaimTrackerWorktree(
	target: TrackerWorktreeReclaimTarget,
	session: TrackerWorktreeSession,
	signal: AbortSignal
): Promise<string | null> {
	const { path, repositories, remotes } = target;
	const { tmux, receipt } = session;
	if (!lstatSync(path).isDirectory() || !launcherMetadataOnly(path, true))
		return 'has files outside the managed checkout';
	const socket = trackerSocket(receipt.node, receipt.socket);
	// Without the token, a session of this name under any owner keeps the checkout.
	const presence = await probeManagedTmuxSession({ tmux, socket }, receipt.tmux, undefined, signal);
	if (presence !== 'absent') return 'its tmux session may still exist';
	const worktree = join(path, 'worktree');
	const repo = await trackerWorktreeOwner(worktree, repositories, signal);
	if (!repo) return 'not a worktree of a configured repository';
	const reason = await inspectTrackerWorktree(worktree, { repo, remotes }, signal);
	if (reason) return reason;
	if (!session.stillReleased()) return 'a tracker record now holds it';
	if (!launcherMetadataOnly(path, true)) return 'new files outside the managed checkout';
	const removed = await trackerWorktreeGit(repo, ['worktree', 'remove', worktree], signal, {
		// Installed packages make large trees; stopping half way would leave them looking edited.
		timeoutMs: 600_000
	});
	if (removed.code !== 0) return 'git refused to remove it';
	return removeLauncherMetadata(path);
}

function removeLauncherMetadata(path: string): string | null {
	if (!launcherMetadataOnly(path, false)) return 'new files outside the managed checkout';
	for (const entry of readdirSync(path)) {
		if (entry !== 'receipt.json' && launcherFiles.has(entry)) unlinkSync(join(path, entry));
	}
	unlinkSync(join(path, 'receipt.json'));
	rmdirSync(path);
	return null;
}

function launcherMetadataOnly(path: string, hasCheckout: boolean): boolean {
	return readdirSync(path, { withFileTypes: true }).every((entry) =>
		entry.name === 'worktree' && hasCheckout
			? entry.isDirectory()
			: entry.isFile() && launcherFiles.has(entry.name)
	);
}
