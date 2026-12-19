// @harness-uid u_fyf7e7kyi5
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import {
	checkTrackerManagedReceipt,
	managedSessionName,
	trackerManagedToken
} from './trackerManagedLaunchReceipt';
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';
import { trackerSocket } from './trackerManagedWorkerProcess';
import { watchdogManualPrefix } from '../../../services/projects-sessions/WatchdogPaneService';
import { snapshotPaneTree, terminateTrackedTree } from './trackerFinishedRunProcesses';
import type { TrackerTmuxClose, TrackerTmuxPane } from '../TrackerTmuxAdapter.types';
import {
	matchesTrackerTmuxPane,
	trackerPaneFormat,
	trackerSessionName,
	trackerTmuxSockets
} from './trackerTmuxPane';

const managedName = /^auto-[a-z0-9]{6,10}-r[1-9][0-9]*$/;

export function closePaneNames(input: TrackerTmuxClose) {
	const { pane, attempt, observed } = input;
	if (observed) return !attempt && watchdogManualPrefix(pane.name) ? trackerSessionName : null;
	if (!managedName.test(pane.name) || (attempt && !/^[a-f0-9]{64}$/.test(attempt))) return null;
	return managedName;
}

export function closePaneCandidate(input: TrackerTmuxClose, layouts: TrackerTmuxPane[]) {
	const { pane, observed } = input;
	return layouts.find(
		({ pane: candidate }) =>
			(candidate.runnerSocket || observed === true) &&
			!candidate.attached &&
			candidate.name === pane.name &&
			matchesTrackerTmuxPane(candidate, pane)
	);
}

/** Let the tmux server recheck the pane's identity and owner in the command that kills it. */
export async function killUnchangedPane(
	observed: TrackerTmuxPane,
	{ attempt, stillComplete }: TrackerTmuxClose,
	command: (args: string[]) => ReturnType<typeof runTrackerHostCommand>
): Promise<boolean> {
	const { id, raw, pid } = observed;
	// Snapshot the whole pane process tree before kill-session sends SIGHUP.
	const tracked = await snapshotPaneTree(pid);
	if (!stillComplete()) return false;
	const identity = `#{==:${trackerPaneFormat},${raw}}`;
	const owner = `#{==:#{HARNESS_TRACKER_ATTEMPT},${attempt ?? ''}}`;
	const guard = `#{&&:${identity},${owner}}`;
	const closed = 'tracker-session-closed';
	const result = await command([
		'if-shell',
		'-F',
		'-t',
		id,
		guard,
		`display-message -p ${closed} ; kill-session -t ${id}`
	]);
	if (result.code !== 0 || result.stdout.trim() !== closed) return false;
	if (tracked) await terminateTrackedTree(tracked);
	return true;
}

export async function stopManagedRun(
	{ directory, tmux }: { directory: string; tmux: string },
	run: TrackerRunReceipt,
	signal: AbortSignal
): Promise<boolean> {
	const { node, item_id: itemId, id: runId } = run;
	const key = attemptKey(run);
	const token = trackerManagedToken(node, key);
	const name = managedSessionName(itemId, runId);
	const path = join(directory, token);
	const record = checkTrackerManagedReceipt(path, node, key);
	const sockets = record ? [trackerSocket(node, record.socket)] : trackerTmuxSockets(node);
	for (const socket of sockets) {
		const stopped = await stopManagedSocketSession(
			{ tmux, socket, name, token, path, run, record },
			signal
		);
		if (!stopped) return false;
	}
	return true;
}

async function stopManagedSocketSession(
	{
		tmux,
		socket,
		name,
		token,
		path,
		run,
		record
	}: {
		tmux: string;
		socket: string;
		name: string;
		token: string;
		path: string;
		run: TrackerRunReceipt;
		record: TrackerManagedReceipt | undefined;
	},
	signal: AbortSignal
): Promise<boolean> {
	const probe = await managedTmuxEnvironment(tmux, socket, name, signal);
	if (managedSessionAbsent(probe, name)) {
		cleanupAbsentManagedRun(record, run, name, path);
		return true;
	}
	if (!matchesManagedStop(record, run, { name, token }, probe)) return false;
	// Recheck ownership inside the tmux server before terminating the exact session.
	const panes = await managedSessionPanes(tmux, socket, name, signal);
	if (!panes.length) return false;
	const tracked = await Promise.all(panes.map(({ pid }) => snapshotPaneTree(pid)));
	const result = await runTrackerHostCommand(
		tmux,
		[
			'-L',
			socket,
			'if-shell',
			'-F',
			'-t',
			panes[0].id,
			`#{&&:#{==:#{HARNESS_TRACKER_ATTEMPT},${token}},#{==:#{session_name},${name}}}`,
			`display-message -p tracker-session-stopped ; kill-session -t =${name}`
		],
		signal
	);
	if (result.code !== 0 || result.stdout.trim() !== 'tracker-session-stopped') return false;
	await terminatePaneTrees(tracked);
	const after = await managedTmuxEnvironment(tmux, socket, name, signal);
	const stopped = managedSessionAbsent(after, name);
	if (stopped) requestResourceCleanup(path);
	return stopped;
}

async function terminatePaneTrees(trees: readonly Awaited<ReturnType<typeof snapshotPaneTree>>[]) {
	for (const tree of trees) if (tree) await terminateTrackedTree(tree);
}

async function managedSessionPanes(
	tmux: string,
	socket: string,
	name: string,
	signal: AbortSignal
) {
	const result = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'list-panes', '-s', '-t', `=${name}`, '-F', '#{pane_id} #{pane_pid}'],
		signal
	);
	if (result.code !== 0) return [];
	return result.stdout.split('\n').flatMap((line) => {
		const [id, rawPid] = line.trim().split(' ');
		const pid = Number(rawPid);
		return /^%[0-9]+$/.test(id ?? '') ? [{ id, pid: Number.isSafeInteger(pid) ? pid : 0 }] : [];
	});
}

function matchesManagedStop(
	record: TrackerManagedReceipt | undefined,
	run: TrackerRunReceipt,
	{ name, token }: { name: string; token: string },
	probe: { code: number; stdout: string }
) {
	if (probe.code !== 0) return false;
	if (record) {
		return (
			record.itemId === run.item_id &&
			record.runId === run.id &&
			record.tmux === name &&
			probe.stdout.trim() === `HARNESS_TRACKER_ATTEMPT=${record.token}`
		);
	}
	return (
		run.tmux === name &&
		run.session_id === token &&
		probe.stdout.trim() === `HARNESS_TRACKER_ATTEMPT=${token}`
	);
}
export function managedTmuxEnvironment(
	tmux: string,
	socket: string,
	name: string,
	signal: AbortSignal
) {
	return runTrackerHostCommand(
		tmux,
		['-L', socket, 'show-environment', '-t', `=${name}`, 'HARNESS_TRACKER_ATTEMPT'],
		signal
	);
}

export function missingTmuxSession(stderr: string, name: string): boolean {
	return (
		stderr.trim() === `no such session: =${name}` ||
		stderr.trim() === `can't find session: =${name}` ||
		/^(?:no server running on |no sessions$|error connecting to .+ \(No such file or directory\)$)/.test(
			stderr.trim()
		)
	);
}

function cleanupAbsentManagedRun(
	record: TrackerManagedReceipt | undefined,
	run: TrackerRunReceipt,
	name: string,
	path: string
) {
	if (record?.itemId === run.item_id && record.runId === run.id && record.tmux === name)
		requestResourceCleanup(path);
}

function requestResourceCleanup(attempt: string) {
	const directory = join(attempt, 'hygiene');
	if (existsSync(directory)) writeFileSync(join(directory, 'closing'), '', { mode: 0o600 });
}

function managedSessionAbsent(result: { code: number; stderr: string }, name: string) {
	return result.code === 1 && missingTmuxSession(result.stderr, name);
}
