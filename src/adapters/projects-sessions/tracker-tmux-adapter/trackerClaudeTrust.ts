// @harness-uid u_lkvgwgi2xf
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerClaudeTrustPane } from './trackerClaudeTrust.types';

const dialog =
	/^\s*Accessing workspace:\s*$[\s\S]*^\s*Quick safety check: Is this a project you created or one you trust\?[\s\S]*Enter to confirm\s*·\s*Esc to cancel\s*$/m;
const noSelected = /^\s*❯\s+No, exit\s*\n\s*Yes, I trust this folder\s*$/m;
const geminiTrust =
	/^Accessing workspace:\s*$[\s\S]*^Do you trust the contents of this project\?\s*$[\s\S]*^> Yes, I trust this folder[ \t]*\n[ \t]+No, exit[ \t]*$/m;
const ownedOrigin =
	/^(?:(?:https:\/\/|ssh:\/\/git@)github\.com\/|git@github\.com:)dafuga\/[a-z0-9_.-]+$/i;

export function claudeTrustDialog(screen: string): boolean {
	return dialog.test(screen.trimEnd());
}

/**
 * Answer the folder-trust dialog once, only in an unattended pane sitting in the attempt's own
 * checkout of one of Daniel's repositories. Returns false when the dialog must stay for a person.
 */
export async function confirmOwnedWorktreeTrust(
	pane: TrackerClaudeTrustPane,
	screen: string,
	signal: AbortSignal
): Promise<boolean> {
	if (!noSelected.test(screen) || !(await ownedWorktree(pane, signal))) return false;
	return sendTrustKeys(pane, 'Down Enter', signal);
}

/** Pre-trust a launcher-approved workspace in Antigravity CLI settings before starting agy. */
export function pretrustGeminiWorkspace(home: string, worktree: string): void {
	const settingsPath = join(home, '.gemini', 'antigravity-cli', 'settings.json');
	const targets = canonicalPaths(worktree);
	let current: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(readFileSync(settingsPath, 'utf8'));
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
		current = parsed as Record<string, unknown>;
	} catch (error) {
		if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) return;
	}
	const existing = Array.isArray(current.trustedWorkspaces)
		? current.trustedWorkspaces.filter((entry): entry is string => typeof entry === 'string')
		: [];
	const missing = targets.filter((target) => !existing.includes(target));
	if (!missing.length) return;
	mkdirSync(dirname(settingsPath), { recursive: true, mode: 0o700 });
	const tmpPath = `${settingsPath}.tmp-${process.pid}-${Date.now()}`;
	writeFileSync(
		tmpPath,
		JSON.stringify({ ...current, trustedWorkspaces: [...existing, ...missing] }, null, 2),
		{ mode: 0o600 }
	);
	renameSync(tmpPath, settingsPath);
}

function canonicalPaths(worktree: string): string[] {
	try {
		const resolved = realpathSync(worktree);
		return resolved === worktree ? [worktree] : [resolved, worktree];
	} catch {
		return [worktree];
	}
}

/** Wait briefly for Antigravity’s trust dialog in a launcher-owned checkout. */
export async function confirmGeminiWorktreeTrust(
	pane: TrackerClaudeTrustPane,
	signal: AbortSignal
) {
	if (!(await ownedWorktree(pane, signal)) && !(await approvedInPlaceWorkdir(pane, signal))) return;
	const { tmux, socket, name } = pane;
	for (let attempt = 0; attempt < 8; attempt++) {
		const screen = await runTrackerHostCommand(
			tmux,
			['-L', socket, 'capture-pane', '-p', '-t', `=${name}:`],
			signal
		);
		if (screen.code !== 0 || /^\? for shortcuts\s+.*· Gemini\b/mu.test(screen.stdout)) return;
		if (geminiTrust.test(screen.stdout)) {
			await sendTrustKeys(pane, 'Enter', signal);
			return;
		}
		await delay(400, undefined, { signal });
	}
}

async function sendTrustKeys(pane: TrackerClaudeTrustPane, keys: string, signal: AbortSignal) {
	// Claim before sending keys so one launch is never approved twice.
	writeFileSync(join(pane.directory, 'trust-confirmed'), '', { mode: 0o600, flag: 'wx' });
	const { tmux, socket, name, token } = pane;
	const detached = `#{&&:#{==:#{HARNESS_TRACKER_ATTEMPT},${token}},#{==:#{session_attached},0}}`;
	const guard = keys === 'Enter' ? `#{&&:${detached},#{==:#{HARNESS_TRACKER_GEMINI},1}}` : detached;
	const sent = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'if-shell', '-F', '-t', `=${name}:`, guard, `send-keys -t =${name}: ${keys}`],
		signal
	);
	return sent.code === 0;
}

async function ownedWorktree(
	{ tmux, socket, name, directory }: TrackerClaudeTrustPane,
	signal: AbortSignal
): Promise<boolean> {
	try {
		const worktree = realpathSync(join(directory, 'worktree'));
		const cwd = await runTrackerHostCommand(
			tmux,
			['-L', socket, 'display-message', '-p', '-t', `=${name}:`, '#{pane_current_path}'],
			signal
		);
		if (cwd.code !== 0 || realpathSync(cwd.stdout.trimEnd()) !== worktree) return false;
		const git = (...args: string[]) =>
			runTrackerHostCommand('/usr/bin/git', ['-C', worktree, ...args], signal);
		const [configured, effective] = await Promise.all([
			git('config', '--get-all', 'remote.origin.url'),
			git('remote', 'get-url', '--all', 'origin')
		]);
		const origin = configured.stdout.trim();
		return configured.code === 0 && effective.stdout.trim() === origin && ownedOrigin.test(origin);
	} catch {
		signal.throwIfAborted();
		return false;
	}
}

async function approvedInPlaceWorkdir(
	{ tmux, socket, name, directory }: TrackerClaudeTrustPane,
	signal: AbortSignal
): Promise<boolean> {
	try {
		const recorded = readFileSync(join(directory, 'working-directory'), 'utf8').trim();
		if (!recorded) return false;
		const workdir = realpathSync(recorded);
		const cwd = await runTrackerHostCommand(
			tmux,
			['-L', socket, 'display-message', '-p', '-t', `=${name}:`, '#{pane_current_path}'],
			signal
		);
		return cwd.code === 0 && realpathSync(cwd.stdout.trimEnd()) === workdir;
	} catch {
		signal.throwIfAborted();
		return false;
	}
}
