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
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import {
	attemptKey,
	trackerCloudNode
} from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	confirmCloudStartupAbsent,
	stopCloudSession
} from './trackerCloudAttach';
import {
	inspectCloudSession,
	readCloudReceipt,
	readCloudUsage,
	startCloudSession
} from './trackerCloudLauncher';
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
	const { client, platform = process.platform, transcriptRoots = [], now = Date.now, cloud } = options;
	const tmux = controlledTrackerExecutable(config.tmux);
	const directory = privateTrackerDirectory(config.stateDirectory);
	const executables = () => sessionExecutables(config);
	const { profiles } = executables();
	const usage = trackerManagedUsage(
		directory,
		platform === 'darwin' ? profiles.native?.profile : undefined,
		transcriptRoots
	);
	return {
		readUsage: (run, signal) => readUsageForRun(directory, usage, run, signal),
		inspect: ({ node, keys }, signal) =>
			inspectManagedSessions({ directory, tmux, executables, node, keys, now }, signal),
		verify: trackerManagedVerification(directory),
		stop: (run, signal) =>
			run.launch_target === trackerCloudNode
				? stopCloudSession(directory, run.node, attemptKey(run))
				: stopManagedRun({ directory, tmux }, run, signal),
		confirmNeverStarted: (run, signal) =>
			run.launch_target === trackerCloudNode
				? Promise.resolve(confirmCloudStartupAbsent(directory, run, readCloudReceipt))
				: confirmManagedStartupAbsent({ directory, tmux }, run, signal),
		start: (input, signal) =>
			startSessionEntry({ directory, tmux, executables, platform, client, now, cloud }, input, signal)
	};
}

/** What the links point at now: activations and provider updates repoint them under the daemon. */
function sessionExecutables(config: TrackerManagedLaunchConfig) {
	const trackerBin = realpathSync(config.trackerBinDirectory);
	const trackerExecutable = join(trackerBin, 'harness');
	controlledTrackerExecutable(trackerExecutable);
	return { trackerBin, trackerExecutable, profiles: validateManagedProfiles(config) };
}

async function startSessionEntry(
	bindings: TrackerManagedStartBindings,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<TrackerHostStartReply> {
	if (!validStartInput(input)) return { status: 'rejected' };
	if (input.target === trackerCloudNode) {
		const { trackerBin, profiles } = bindings.executables();
		if (!profiles.native?.claude) return { status: 'rejected' };
		return startCloudSession(
			{ directory: bindings.directory, trackerBin, claude: profiles.native.claude, cloud: bindings.cloud, now: bindings.now },
			input,
			signal
		);
	}
	return startManagedSession(bindings, input, signal);
}

async function startManagedSession(
	{ directory, tmux, executables, platform, client, now }: TrackerManagedStartBindings,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<TrackerHostStartReply> {
	const token = trackerManagedToken(input.node, input.key);
	const runDirectory = join(directory, token);
	const script = join(runDirectory, 'launch.sh');
	const briefPath = join(runDirectory, 'brief.md');
	const { trackerBin, trackerExecutable, profiles } = executables();
	const command = await trackerManagedProviderCommand(profiles, input, briefPath, platform);
	if (!command) return { status: 'rejected' };
	const rejected = !existsSync(runDirectory)
		? await managedProviderRejection(input, { trackerBin, command }, signal)
		: undefined;
	if (rejected) return rejected;
	const refusal = reserveLaunchDirectory(runDirectory)
		? await prepareAndLaunchTmux({ tmux, trackerBin, trackerExecutable, runDirectory, script, briefPath, command }, input, client, signal)
		: undefined;
	if (typeof refusal === 'object') return refusal;
	const session = await inspectManagedSession(
		{ directory, tmux, executables, node: input.node, key: input.key, now },
		signal
	);
	if (!session && refusal) throw new Error(refusal);
	return managedStartReply(session);
}

async function prepareAndLaunchTmux(
	ctx: { tmux: string; trackerBin: string; trackerExecutable: string; runDirectory: string; script: string; briefPath: string; command: TrackerManagedCommand },
	input: TrackerHostStartRequest,
	client: TrackerManagedStartBindings['client'],
	signal: AbortSignal
): Promise<string | TrackerHostStartReply | undefined> {
	const plan = await prepareManagedLaunch(
		{ directory: ctx.runDirectory, script: ctx.script, briefPath: ctx.briefPath, command: ctx.command },
		input,
		client,
		signal
	);
	if ('failure' in plan) return { status: 'rejected', detail: trackerStartupCause(plan.failure) };
	return launchTmux(
		{ tmux: ctx.tmux, trackerBin: ctx.trackerBin, trackerExecutable: ctx.trackerExecutable, worktree: plan.worktree, windowName: input.sessionName },
		plan.receipt,
		{ ...plan, script: ctx.script, cpuBudget: input.cpuBudget },
		signal
	);
}

function managedStartReply(session: TrackerHostSession | undefined): TrackerHostStartReply {
	if (session?.startupFailure)
		return { status: 'rejected', reason: session.startupFailure, ...(session.diagnostic && { detail: session.diagnostic }) };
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
	return { status: 'rejected', detail: 'Antigravity sign-in or the requested Gemini model is unavailable on this host' };
}

function validStartInput(input: TrackerHostStartRequest): boolean {
	return /^[a-z0-9]{6,10}$/.test(input.itemId) && Number.isSafeInteger(input.runId) && input.runId > 0;
}

async function inspectManagedSessions(
	ctx: { directory: string; tmux: string; executables: TrackerManagedStartBindings['executables']; node: string; keys: readonly string[]; now: () => number },
	signal: AbortSignal
) {
	const sessions = [];
	for (const key of ctx.keys) {
		const session = await inspectManagedSession({ ...ctx, key }, signal);
		if (session) sessions.push(session);
	}
	return sessions;
}

async function inspectManagedSession(
	{ directory, tmux, executables, node, key, now }: { directory: string; tmux: string; executables: TrackerManagedStartBindings['executables']; node: string; key: string; now: () => number },
	signal: AbortSignal
) {
	const path = join(directory, trackerManagedToken(node, key));
	if (readCloudReceipt(path))
		return inspectCloudSession({ directory, node, key, trackerBin: executables().trackerBin, now }, signal);
	const record = checkTrackerManagedReceipt(path, node, key);
	if (!record) return undefined;
	const socket = trackerSocket(node, record.socket);
	const presence = await probeManagedTmuxSession({ tmux, socket }, record.tmux, record.token, signal);
	const session = trackerManagedEvidence(path, record, presence);
	return session && record.checkClaudeStartup
		? confirmManagedClaudeStartup({ path, receipt: record, tmux, socket, live: presence === 'live' }, session, signal)
		: session;
}

async function readUsageForRun(
	directory: string,
	managedUsage: TrackerHostLaunchPort['readUsage'],
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	if (run.launch_target === trackerCloudNode)
		return readCloudUsage(directory, run.node, attemptKey(run));
	return managedUsage?.(run, signal);
}
