// @harness-uid u_fyf7e7kyi5
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { controlledTrackerExecutable } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerManagedLaunchConfig } from '../../../services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartReply,
	TrackerHostSession,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import {
	checkTrackerManagedReceipt,
	confirmManagedClaudeStartup,
	trackerManagedEvidence,
	trackerManagedToken
} from './trackerManagedLaunchReceipt';
import type {
	TrackerManagedCommand,
	TrackerManagedLauncherOptions,
	TrackerManagedStartBindings
} from './trackerManagedHostLauncher.types';
import { prepareManagedLaunch, reserveLaunchDirectory } from './trackerManagedPreparation';
import { trackerManagedUsage } from './trackerManagedUsage';
import { trackerStartupCause } from './trackerStartupCause';
import { trackerManagedVerification } from './trackerManagedVerification';
import {
	confirmManagedStartupAbsent,
	probeManagedTmuxSession,
	launchTmux,
	trackerSocket
} from './trackerManagedWorkerProcess';
import { stopManagedRun } from './trackerTmuxClose';
import { trackerGeminiModelAvailable } from './trackerManagedGeminiCommand';
import {
	privateTrackerDirectory,
	trackerClaudeAuthProblem,
	trackerManagedProviderCommand,
	trackerManagedProviderEnvironment,
	validateManagedProfiles
} from './trackerManagedProviderCommands';

export function trackerManagedHostLauncher(
	config: TrackerManagedLaunchConfig,
	options: TrackerManagedLauncherOptions
): TrackerHostLaunchPort {
	const { client, platform = process.platform, transcriptRoots = [] } = options;
	const tmux = controlledTrackerExecutable(config.tmux);
	const directory = privateTrackerDirectory(config.stateDirectory);
	const executables = () => sessionExecutables(config);
	// A launcher with unusable executables refuses to build; each launch resolves them again.
	const { profiles } = executables();
	return {
		readUsage: trackerManagedUsage(
			directory,
			platform === 'darwin' ? profiles.native?.profile : undefined,
			transcriptRoots
		),
		inspect: ({ node, keys }, signal) =>
			inspectManagedSessions({ directory, tmux, node, keys }, signal),
		verify: trackerManagedVerification(directory),
		stop: (run, signal) => stopManagedRun({ directory, tmux }, run, signal),
		confirmNeverStarted: (run, signal) =>
			confirmManagedStartupAbsent({ directory, tmux }, run, signal),
		start: (input, signal) =>
			startManagedSession({ directory, tmux, executables, platform, client }, input, signal)
	};
}

/** What the links point at now: activations and provider updates repoint them under the daemon. */
function sessionExecutables(config: TrackerManagedLaunchConfig) {
	const trackerBin = realpathSync(config.trackerBinDirectory);
	// Validate the installed binary, but give workers the path the installer updates.
	const trackerExecutable = join(trackerBin, 'harness');
	controlledTrackerExecutable(trackerExecutable);
	return {
		trackerBin,
		trackerExecutable,
		profiles: validateManagedProfiles(config)
	};
}

async function startManagedSession(
	{ directory, tmux, executables, platform, client }: TrackerManagedStartBindings,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<TrackerHostStartReply> {
	const token = trackerManagedToken(input.node, input.key);
	const runDirectory = join(directory, token);
	const script = join(runDirectory, 'launch.sh');
	const briefPath = join(runDirectory, 'brief.md');
	// Resolved before the attempt is reserved, so a broken link leaves nothing behind.
	const { trackerBin, trackerExecutable, profiles } = executables();
	const command = await trackerManagedProviderCommand(
		profiles,
		withSandboxContext(input, runDirectory, directory),
		briefPath,
		platform
	);
	if (!command || !validStartInput(input)) return { status: 'rejected' };
	const rejected = existsSync(runDirectory)
		? undefined
		: await managedProviderRejection(input, { trackerBin, command }, signal);
	if (rejected) return rejected;
	let refusal: string | undefined;
	if (reserveLaunchDirectory(runDirectory)) {
		const plan = await prepareManagedLaunch(
			{ directory: runDirectory, script, briefPath, command },
			input,
			client,
			signal
		);
		if ('failure' in plan) return { status: 'rejected', detail: trackerStartupCause(plan.failure) };
		const target = { tmux, trackerBin, trackerExecutable, worktree: plan.worktree };
		refusal = await launchTmux(
			{ ...target, windowName: input.sessionName },
			plan.receipt,
			{ ...plan, script, cpuBudget: input.cpuBudget },
			signal
		);
	}
	const session = await inspectManagedSession(
		{ directory, tmux, node: input.node, key: input.key },
		signal
	);
	// tmux can fail after the worker ran, so its refusal only counts without a session.
	if (!session && refusal) throw new Error(refusal);
	return managedStartReply(session);
}

function withSandboxContext(
	input: TrackerHostStartRequest,
	runDirectory: string,
	stateDirectory: string
): TrackerHostStartRequest {
	if (input.sandbox) return input;
	const worktree = 'workdir' in input ? input.workdir : join(runDirectory, 'worktree');
	const gitDirectory = 'repo' in input ? join(input.repo, '.git') : undefined;
	return { ...input, sandbox: { worktree, ...(gitDirectory && { gitDirectory }), stateDirectory } };
}

function managedStartReply(session: TrackerHostSession | undefined): TrackerHostStartReply {
	if (session?.startupFailure)
		return {
			status: 'rejected',
			reason: session.startupFailure,
			...(session.diagnostic && { detail: session.diagnostic })
		};
	return session ? { status: 'started', session } : { status: 'pending' };
}

async function managedProviderRejection(
	{ backend, selection }: TrackerHostStartRequest,
	{ trackerBin, command }: { trackerBin: string; command: TrackerManagedCommand },
	signal: AbortSignal
): Promise<TrackerHostStartReply | undefined> {
	if (backend !== 'native') return undefined;
	if (selection.provider === 'claude') {
		const reason = await trackerClaudeAuthProblem(trackerBin, command, signal);
		return reason ? { status: 'rejected', reason } : undefined;
	}
	if (selection.provider !== 'gemini') return undefined;
	const environment = trackerManagedProviderEnvironment(trackerBin, command);
	if (await trackerGeminiModelAvailable(command, environment, signal)) return undefined;
	return {
		status: 'rejected',
		detail: 'Antigravity sign-in or the requested model is unavailable on this host'
	};
}

function validStartInput(input: TrackerHostStartRequest): boolean {
	return (
		/^[a-z0-9]{6,10}$/.test(input.itemId) && Number.isSafeInteger(input.runId) && input.runId > 0
	);
}

async function inspectManagedSessions(
	{
		directory,
		tmux,
		node,
		keys
	}: { directory: string; tmux: string; node: string; keys: readonly string[] },
	signal: AbortSignal
) {
	const sessions = [];
	for (const key of keys) {
		const session = await inspectManagedSession({ directory, tmux, node, key }, signal);
		if (session) sessions.push(session);
	}
	return sessions;
}

async function inspectManagedSession(
	{ directory, tmux, node, key }: { directory: string; tmux: string; node: string; key: string },
	signal: AbortSignal
) {
	const path = join(directory, trackerManagedToken(node, key));
	const record = checkTrackerManagedReceipt(path, node, key);
	if (!record) return undefined;
	const socket = trackerSocket(node, record.socket);
	const presence = await probeManagedTmuxSession(
		{ tmux, socket },
		record.tmux,
		record.token,
		signal
	);
	const session = trackerManagedEvidence(path, record, presence);
	return session && record.checkClaudeStartup
		? confirmManagedClaudeStartup(
				{ path, receipt: record, tmux, socket, live: presence === 'live' },
				session,
				signal
			)
		: session;
}
