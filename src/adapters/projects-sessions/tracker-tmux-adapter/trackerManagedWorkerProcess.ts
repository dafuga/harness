// @harness-uid u_fyf7e7kyi5
import { trackerComputerHygieneRule } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerComputerHygieneRule';
import { trackerSecretSafetyRule } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerSecretSafetyRule';
import { dirname, join } from 'node:path';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
	TrackerManagedExec,
	TrackerManagedTarget,
	TrackerManagedReceipt,
	TrackerManagedPresence
} from './trackerManagedHostLauncher.types';

import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	checkTrackerManagedReceipt,
	hasManagedStartupEvidence,
	managedSessionName,
	trackerManagedToken
} from './trackerManagedLaunchReceipt';
import { trackerTmuxSockets } from './trackerTmuxPane';
import { managedTmuxEnvironment, missingTmuxSession } from './trackerTmuxClose';
import { trackerManagedProviderEnvironment } from './trackerManagedProviderCommands';
import { trackerCpuBudgetEnvironment } from '../../../utils/projects-sessions/trackerCpuBudget';
import { trackerStartupCause } from './trackerStartupCause';
import { confirmGeminiWorktreeTrust } from './trackerClaudeTrust';
export { trackerManagedWorkerScript as workerScript } from './trackerManagedWorkerScript';

function launchEnvironment(
	{ tmux, trackerBin, trackerExecutable }: TrackerManagedTarget,
	{ node, socket, itemId, runId, tmux: pane }: TrackerManagedReceipt,
	{ command, clientPath, guestAuthFile, cpuBudget, maxRunMinutes }: TrackerManagedExec
) {
	return [
		...Object.entries(trackerManagedProviderEnvironment(trackerBin, command)).map(
			([name, value]) => `${name}=${value}`
		),
		`HARNESS_TRACKER_CONFIG=${clientPath}`,
		`HARNESS_EXECUTABLE=${trackerExecutable}`,
		'HARNESS_TRACKER_LEGACY_BIN=/dev/null/tracker',
		`HARNESS_TRACKER_HYGIENE=${dirname(clientPath)}/hygiene`,
		`HARNESS_TRACKER_MAX_RUN_MINUTES=${maxRunMinutes}`,
		`TRACKER_ITEM_ID=${itemId}`,
		`TRACKER_RUN_ID=${runId}`,
		`HARNESS_TRACKER_NODE=${node}`,
		`HARNESS_TRACKER_TMUX=${tmux}`,
		`HARNESS_TRACKER_SOCKET=${trackerSocket(node, socket)}`,
		`HARNESS_TRACKER_PANE=${pane}`,
		...(command.argv.includes('--prompt-interactive') ? ['HARNESS_TRACKER_GEMINI=1'] : []),
		...(command.muse ? ['HARNESS_TRACKER_MUSE=1'] : []),
		...(command.keyStdinFile ? [`HARNESS_TRACKER_KEY_STDIN_FILE=${command.keyStdinFile}`] : []),
		...(command.image ? [`HARNESS_TASK_DOCKER_IMAGE=${command.image}`] : []),
		...(command.image && guestAuthFile ? [`HARNESS_TRACKER_GUEST_AUTH_FILE=${guestAuthFile}`] : []),
		...(cpuBudget ? trackerCpuBudgetEnvironment(cpuBudget) : [])
	];
}

/** Start a detached worker. Outside the home project, lower priority lets Harbor win contention. */
export async function launchTmux(
	target: TrackerManagedTarget,
	receipt: TrackerManagedReceipt,
	execution: TrackerManagedExec,
	signal: AbortSignal
): Promise<string | undefined> {
	const { tmux, worktree, windowName } = target;
	const { node, socket, token } = receipt;
	const { script, command, cpuBudget } = execution;
	const environment = launchEnvironment(target, receipt, execution);
	const gemini = environment.includes('HARNESS_TRACKER_GEMINI=1');
	const created = await runTrackerHostCommand(
		tmux,
		[
			'-f',
			'/dev/null',
			'-L',
			trackerSocket(node, socket),
			'new-session',
			'-d',
			'-s',
			receipt.tmux,
			...(windowName ? ['-n', windowName] : []),
			'-e',
			`HARNESS_TRACKER_ATTEMPT=${token}`,
			...(gemini ? ['-e', 'HARNESS_TRACKER_GEMINI=1'] : []),
			'-c',
			worktree,
			'/usr/bin/env',
			'-i',
			...environment,
			'/bin/sh',
			script,
			dirname(script),
			token,
			...(cpuBudget ? ['/usr/bin/nice', '-n', '10'] : []),
			...command.argv
		],
		signal,
		{ phase: 'tmux-launch' }
	);
	if (created.code !== 0)
		return trackerStartupCause(`tmux could not start the session: ${created.stderr}`);
	if (gemini) {
		const socket = trackerSocket(node, receipt.socket);
		const dir = dirname(script);
		await confirmGeminiWorktreeTrust(
			{ tmux, socket, name: receipt.tmux, token, directory: dir },
			signal
		);
	}
	return undefined;
}

export function trackerSocket(node: string, socket?: TrackerManagedReceipt['socket']): string {
	return socket ?? (node === 'harbor-mbp-2' ? 'claude' : 'default');
}

const museBriefRule =
	'Muse sessions may not deploy to any environment. Leave deployment work to a separate authorized session. For code changes, record the PR on your item with tracker note using the exact text "Ember pull request: <PR URL>". Send Chief of Staff the PR URL and exact head SHA. Ask for a separate item titled "Sol review for <owner/repo>#<PR number> at <head SHA>" and a Codex Sol (gpt-6.2-sol:medium) review. Wait for a passing review on that head before landing.';

export function managedBrief(input: TrackerHostStartRequest, checkout?: string): string {
	const { backend, itemId, selection } = input;
	const rules = [trackerSecretSafetyRule, trackerComputerHygieneRule];
	const task = rules.reduce((value, rule) => value.replace(rule + '\n\n', ''), input.brief);
	const museRule = selection?.provider === 'muse' ? museBriefRule : undefined;
	const brief = [...rules, checkout, museRule, task].filter(Boolean).join('\n\n');
	const source = Buffer.from(brief);
	if (backend !== 'docker' || source.length <= 15_900) return brief;
	const completion = brief.lastIndexOf('## Completion and worktree cleanup');
	const finalInstructions = completion < 0 ? '' : brief.slice(completion);
	const pointer = '\n\nRead the full task with `tracker show ' + itemId + '`.\n\n';
	// The orchestrator refuses briefs over 16,000 bytes, so the final instructions come first.
	const room = 15_900 - Buffer.byteLength(pointer + finalInstructions);
	// Streaming decode drops a character cut in half; a replacement character would exceed the budget.
	const cut = source.subarray(0, Math.min(14_500, room));
	const header = new TextDecoder().decode(cut, { stream: true });
	return header + pointer + finalInstructions;
}

function matchesAttempt(
	run: TrackerRunReceipt,
	record: TrackerManagedReceipt | undefined,
	name: string,
	token: string
) {
	if (record && (record.itemId !== run.item_id || record.runId !== run.id || record.tmux !== name))
		return false;
	if (run.state === 'queued') return true;
	return run.tmux === name && (run.session_id === token || Boolean(run.host_session_id));
}

export async function confirmManagedStartupAbsent(
	{ directory, tmux }: { directory: string; tmux: string },
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	const { node, item_id: itemId, id: runId } = run;
	const key = attemptKey(run);
	const token = trackerManagedToken(node, key);
	const path = join(directory, token);
	const name = managedSessionName(itemId, runId);
	const record = checkTrackerManagedReceipt(path, node, key);
	if (!matchesAttempt(run, record, name, token)) return false;
	const started = run.state !== 'queued';
	if (!started && hasManagedStartupEvidence(path)) return false;
	// Cleanup may have removed the only record of the socket chosen at launch.
	const sockets = record ? [trackerSocket(node, record.socket)] : trackerTmuxSockets(node);
	const attemptToken = record?.token ?? (run.session_id === token ? token : undefined);
	const absent = await allSocketsAbsent({ tmux, sockets, name, token: attemptToken }, signal);
	return absent && (started || !hasManagedStartupEvidence(path));
}

async function allSocketsAbsent(
	{
		tmux,
		sockets,
		name,
		token
	}: { tmux: string; sockets: readonly string[]; name: string; token: string | undefined },
	signal: AbortSignal
) {
	for (const socket of sockets) {
		const presence = await probeManagedTmuxSession({ tmux, socket }, name, token, signal);
		if (presence !== 'absent') return false;
	}
	return true;
}

export async function probeManagedTmuxSession(
	{ tmux, socket }: { tmux: string; socket: string },
	name: string,
	token: string | undefined,
	signal: AbortSignal
): Promise<TrackerManagedPresence> {
	const result = await managedTmuxEnvironment(tmux, socket, name, signal);
	if (token && result.code === 0 && result.stdout.trim() === `HARNESS_TRACKER_ATTEMPT=${token}`)
		return probeManagedPanes({ tmux, socket }, name, signal);
	return result.code === 1 && missingTmuxSession(result.stderr, name) ? 'absent' : 'unknown';
}

/** A retained dead pane keeps the session environment after its worker has exited. */
async function probeManagedPanes(
	{ tmux, socket }: { tmux: string; socket: string },
	name: string,
	signal: AbortSignal
): Promise<TrackerManagedPresence> {
	const result = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'list-panes', '-s', '-t', `=${name}:`, '-F', '#{pane_dead}'],
		signal,
		{ phase: 'tmux-probe' }
	);
	const statuses = result.stdout.trim().split('\n');
	if (result.code !== 0 || !statuses.every((status) => status === '0' || status === '1'))
		return 'unknown';
	return statuses.includes('0') ? 'live' : 'absent';
}
