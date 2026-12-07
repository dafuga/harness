// @harness-uid u_fyf7e7kyi5
import { join } from 'node:path';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import {
	attemptKey,
	trackerCloudNode
} from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartReply,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { inspectCloudSession, readCloudReceipt, readCloudUsage } from './trackerCloudLauncher';
import { trackerGeminiModelAvailable } from './trackerManagedGeminiCommand';
import type {
	TrackerManagedCommand,
	TrackerManagedStartBindings
} from './trackerManagedHostLauncher.types';
import {
	checkTrackerManagedReceipt,
	confirmManagedClaudeStartup,
	trackerManagedEvidence,
	trackerManagedToken
} from './trackerManagedLaunchReceipt';
import {
	trackerClaudeAuthProblem,
	trackerManagedProviderEnvironment
} from './trackerManagedProviderCommands';
import { probeManagedTmuxSession, trackerSocket } from './trackerManagedWorkerProcess';

/** Reject a native start before directory reservation when auth or model lookup fails. */
export async function managedProviderRejection(
	request: TrackerHostStartRequest,
	commandSpec: { trackerBin: string; command: TrackerManagedCommand },
	signal: AbortSignal
): Promise<TrackerHostStartReply | undefined> {
	const { backend, selection } = request;
	const { trackerBin, command } = commandSpec;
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

/** Inspect all requested managed and cloud sessions for one host node. */
export async function inspectManagedSessions(
	ctx: {
		directory: string;
		tmux: string;
		executables: TrackerManagedStartBindings['executables'];
		node: string;
		keys: readonly string[];
		now: () => number;
	},
	signal: AbortSignal
) {
	const sessions = [];
	for (const key of ctx.keys) {
		const session = await inspectManagedSession({ ...ctx, key }, signal);
		if (session) sessions.push(session);
	}
	return sessions;
}

/** Inspect a single managed tmux or claude-cloud session by node and attempt key. */
export async function inspectManagedSession(
	ctx: {
		directory: string;
		tmux: string;
		executables: TrackerManagedStartBindings['executables'];
		node: string;
		key: string;
		now: () => number;
	},
	signal: AbortSignal
) {
	const { directory, tmux, executables, node, key, now } = ctx;
	const path = join(directory, trackerManagedToken(node, key));
	if (readCloudReceipt(path)) {
		return inspectCloudSession(
			{ directory, node, key, trackerBin: executables().trackerBin, now },
			signal
		);
	}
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

/** Read recorded usage metrics for a managed or claude-cloud run. */
export async function readUsageForRun(
	directory: string,
	managedUsage: TrackerHostLaunchPort['readUsage'],
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	if (run.launch_target === trackerCloudNode)
		return readCloudUsage(directory, run.node, attemptKey(run));
	return managedUsage?.(run, signal);
}
