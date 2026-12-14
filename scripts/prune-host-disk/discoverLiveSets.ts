// @harness-uid u_n5t4xvpjve
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type { CommandRunner, LiveSets } from '../prune-host-disk.types';
import { runCommand } from './runCommand';

const activeRunStates = new Set(['running', 'queued', 'verifying', 'starting']);

function parseJson<T>(raw: string, label: string): T {
	try {
		return JSON.parse(raw) as T;
	} catch {
		throw new ExpectedCliError(`Invalid JSON returned by ${label}`);
	}
}

export function discoverActiveAttemptKeys(run: CommandRunner = runCommand): Set<string> {
	const activeAttemptKeys = new Set<string>();
	const runsRes = run('tracker', ['runs', '--limit', '1000', '--json'], 30_000);
	if (!runsRes.ok) {
		throw new ExpectedCliError(
			'Refusing attempt pruning: failed to query active runs via tracker runs'
		);
	}
	const runs = parseJson<
		Array<{ item_id?: string; auto_token?: string; attempt?: number; state?: string }>
	>(runsRes.stdout, 'tracker runs');
	for (const entry of runs) {
		if (!entry.item_id || !entry.auto_token || entry.attempt === undefined) continue;
		if (!activeRunStates.has(entry.state ?? '')) continue;
		const key = createHash('sha256')
			.update(`${entry.item_id}:${entry.auto_token}:${entry.attempt}`)
			.digest('hex');
		activeAttemptKeys.add(key);
	}
	collectProcessAttemptKeys(run, activeAttemptKeys);
	return activeAttemptKeys;
}

function collectProcessAttemptKeys(run: CommandRunner, target: Set<string>): void {
	const tmuxRes = run('tmux', ['list-panes', '-a', '-F', '#{pane_current_path}']);
	const psRes = run('ps', ['-axo', 'command=']);
	for (const line of [...tmuxRes.stdout.split('\n'), ...psRes.stdout.split('\n')]) {
		for (const match of line.matchAll(/([0-9a-f]{64})/g)) {
			target.add(match[1]!);
		}
	}
}

export function discoverProtectedAttemptKeys(
	attemptsDir: string,
	run: CommandRunner = runCommand
): Set<string> {
	const protectedAttemptKeys = new Set<string>();
	if (!existsSync(attemptsDir)) return protectedAttemptKeys;
	const dirNames = readdirSync(attemptsDir);
	for (const status of ['open', 'in_progress', 'blocked']) {
		const listRes = run('tracker', ['list', '--status', status, '--json'], 30_000);
		if (!listRes.ok) {
			throw new ExpectedCliError(
				`Refusing attempt pruning: failed to query ${status} items via tracker list`
			);
		}
		const items = parseJson<
			Array<{ title?: string; notes?: string; notes_log?: Array<{ text?: string }> }>
		>(listRes.stdout, `tracker list --status ${status}`);
		const blob = items
			.map(
				(item) =>
					`${item.title ?? ''} ${item.notes ?? ''} ${(item.notes_log ?? []).map((n) => n.text ?? '').join(' ')}`
			)
			.join('\n');
		for (const name of dirNames) {
			if (name.length >= 12 && blob.includes(name.slice(0, 12))) {
				protectedAttemptKeys.add(name);
			}
		}
	}
	return protectedAttemptKeys;
}

export function discoverActiveReleaseNames(toolsDir: string): Set<string> {
	const activeReleaseNames = new Set<string>();
	for (const tool of ['tracker', 'harness']) {
		const link = join(toolsDir, tool);
		if (!existsSync(link) || !lstatSync(link).isSymbolicLink()) continue;
		activeReleaseNames.add(basename(dirname(readlinkSync(link))));
	}
	return activeReleaseNames;
}

export function discoverLiveSets(
	attemptsDir: string,
	toolsDir: string,
	run: CommandRunner = runCommand
): LiveSets {
	return {
		activeAttemptKeys: discoverActiveAttemptKeys(run),
		protectedAttemptKeys: discoverProtectedAttemptKeys(attemptsDir, run),
		activeReleaseNames: discoverActiveReleaseNames(toolsDir)
	};
}
