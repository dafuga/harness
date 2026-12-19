// @harness-uid u_fyf7e7kyi5
import { existsSync, realpathSync } from 'node:fs';
import { setImmediate as yieldToHost } from 'node:timers/promises';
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
import { isTrackerCheckoutActive } from './trackerCheckoutGate';
import { trackerManagedUsage } from './trackerManagedUsage';
import { trackerStartupCause } from './trackerStartupCause';
import { trackerManagedVerification } from './trackerManagedVerification';
import {
	confirmManagedStartupAbsent,
	probeManagedTmuxSession,
	launchTmux,
	trackerSocket
} from './trackerManagedWorkerProcess';
import { managedSessionListing } from './trackerManagedSessionList';
import { stopManagedRun } from './trackerTmuxClose';
import { sweepFinishedRunProcesses } from './trackerFinishedRunProcesses';
import { trackerMuseBudgetHold } from '../../../utils/projects-sessions/trackerMuseBudget';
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
	const {
		client,
		platform = process.platform,
		transcriptRoots = [],
		maxRunMinutes = 480
	} = options;
	const tmux = controlledTrackerExecutable(config.tmux);
	const directory = privateTrackerDirectory(config.stateDirectory);
	const executables = () => sessionExecutables(config);
	// A launcher with unusable executables refuses to build; each launch resolves them again.
	const { profiles } = executables();
	return {
		readUsage: trackerManagedUsage(
			directory,
			platform === 'darwin' || platform === 'linux' ? profiles.native?.profile : undefined,
			transcriptRoots
		),
		inspect: ({ node, keys }, signal) =>
			inspectManagedSessions({ directory, tmux, node, keys }, signal),
		verify: trackerManagedVerification(directory),
		stop: (run, signal) => stopManagedRun({ directory, tmux }, run, signal),
		sweepFinishedProcesses: ({ isFinishedRun }, signal) =>
			sweepFinishedRunProcesses(directory, isFinishedRun, signal, [config.stateDirectory]),
		confirmNeverStarted: (run, signal) =>
			confirmManagedStartupAbsent({ directory, tmux }, run, signal),
		checkoutBusy: () => isTrackerCheckoutActive(directory),
		start: (input, signal) =>
			startManagedSession(
				{ directory, tmux, executables, platform, client, maxRunMinutes },
				input,
				signal
			)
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
	{ directory, tmux, executables, platform, client, maxRunMinutes }: TrackerManagedStartBindings,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<TrackerHostStartReply> {
	const token = trackerManagedToken(input.node, input.key);
	const runDirectory = join(directory, token);
	const script = join(runDirectory, 'launch.sh');
	const briefPath = join(runDirectory, 'brief.md');
	// Resolved before the attempt is reserved, so a broken link leaves nothing behind.
	const { trackerBin, trackerExecutable, profiles } = executables();
	const command = await trackerManagedProviderCommand(profiles, input, briefPath, platform);
	if (!validStartInput(input)) return { status: 'rejected' };
	if (!command)
		return {
			status: 'rejected',
			...(input.selection.provider === 'muse' && {
				detail:
					'Muse requires a native host with Muse Code, a private API key and an eligible launch policy'
			})
		};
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
			{ ...plan, script, cpuBudget: input.cpuBudget, maxRunMinutes },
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
	if (selection.provider === 'muse') {
		const detail = trackerMuseBudgetHold(Date.now());
		return detail ? { status: 'rejected', detail } : undefined;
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
	input: { directory: string; tmux: string; node: string; keys: readonly string[] },
	signal: AbortSignal
) {
	const { directory, tmux, node, keys } = input;
	const sessions = [];
	const unlisted = managedSessionListing(tmux, signal);
	for (const key of keys) {
		// Missing and unlisted sessions can complete entirely in microtasks.
		await yieldToHost(undefined, { signal });
		const session = await inspectManagedSession({ directory, tmux, node, key }, signal, unlisted);
		if (session) sessions.push(session);
	}
	return sessions;
}

async function inspectManagedSession(
	{ directory, tmux, node, key }: { directory: string; tmux: string; node: string; key: string },
	signal: AbortSignal,
	unlisted?: ReturnType<typeof managedSessionListing>
) {
	const path = join(directory, trackerManagedToken(node, key));
	const record = checkTrackerManagedReceipt(path, node, key);
	if (!record) return undefined;
	const socket = trackerSocket(node, record.socket);
	const presence = (await unlisted?.(socket, record.tmux))
		? 'absent'
		: await probeManagedTmuxSession({ tmux, socket }, record.tmux, record.token, signal);
	const session = trackerManagedEvidence(path, record, presence);
	return session && record.checkClaudeStartup
		? confirmManagedClaudeStartup(
				{ path, receipt: record, tmux, socket, live: presence === 'live' },
				session,
				signal
			)
		: session;
}
