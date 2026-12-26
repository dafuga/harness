// @harness-uid u_bl6xl2h4a3
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { z } from 'zod';
import type {
	TrackerLadderConfig,
	TrackerProviderSelection
} from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerDispatchRunner } from '../TrackerDispatchSchedulerService.types';
import type {
	TrackerRunReceipt,
	TrackerReceiptUsage
} from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import type {
	TrackerHostAdapterConfig,
	TrackerHostRepository,
	TrackerWorkerClient
} from './nativeTrackerHostEffects.types';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import type { TrackerWorkerCapabilityProfile } from './trackerWorkerCapabilities';
import type { DockerDaemonProbeResult } from './trackerDockerDaemonProbe.types';
import type { WorkflowPushProbeResult } from './trackerWorkflowPushProbe.types';
import type { TrackerCheckoutSpec } from '../../../utils/projects-sessions/trackerCheckout.types';
import type { claudeStartupFailure, hostSession, hostStart } from './trackerHostLaunchSchema';

export type ClaudeStartupFailure = z.infer<typeof claudeStartupFailure>;

export type TrackerHostSession = z.infer<typeof hostSession>;

export interface TrackerHostDispatchSettings {
	now: () => number;
	role?: 'hub' | 'spoke';
	automaticEnabled?: () => boolean;
	ladderConfig?: TrackerLadderConfig;
}

export interface TrackerHostRouteItem {
	project?: string | null;
	agent?: string | null;
	repo?: string | null;
}

export type TrackerHostTarget = TrackerHostRepository | { workdir: string; platform: 'macos' };

export type TrackerHostRoute = (item: TrackerHostRouteItem) => TrackerHostTarget | undefined;

export interface TrackerHostLaunchContext {
	driver: TrackerHostLaunchPort;
	node: string;
	routeFor: TrackerHostRoute;
	store: TrackerPersistenceService;
	launchClock?: { now?: number; limits?: TrackerLaunchLimits };
}

export type TrackerHostStartReply = z.infer<typeof hostStart>;

export type TrackerHostStartRequest = TrackerHostTarget & {
	node: string;
	itemId: string;
	runId: number;
	key: string;
	selection: TrackerProviderSelection;
	brief: string;
	backend: 'native' | 'docker';
	queuedAt: number;
	/** Cores the session must stay within; it also runs at lower priority. */
	cpuBudget?: number;
	/** "Project: title" for the tmux window and Claude Remote Control. */
	sessionName?: string;
	/** The crashed attempt on this computer whose checkout and conversation this one continues. */
	resume?: { key: string };
	/** Task-level repository checkout mode: empty workspace (`none`) or sparse paths (`sparse`). */
	checkout?: TrackerCheckoutSpec;
};

export interface TrackerHostLaunchPort {
	inspect(
		input: { node: string; keys: readonly string[] },
		signal: AbortSignal
	): Promise<TrackerHostSession[]>;
	start(input: TrackerHostStartRequest, signal: AbortSignal): Promise<TrackerHostStartReply>;
	readUsage?(run: TrackerRunReceipt, signal: AbortSignal): Promise<TrackerReceiptUsage | undefined>;
	/** Run a verify command in the attempt's own worktree. Rejects only when the signal aborts. */
	verify?(
		run: TrackerRunReceipt,
		command: string,
		signal: AbortSignal
	): Promise<TrackerVerifyResult>;
	stop?: TrackerDispatchRunner['stop'];
	sweepFinishedProcesses?(
		input: {
			isFinishedRun: (
				token: string,
				receipt?: { runId: number; itemId: string; tmux: string }
			) => boolean;
		},
		signal: AbortSignal
	): Promise<number>;
	confirmNeverStarted?: TrackerDispatchRunner['confirmNeverStarted'];
	/** Whether a git worktree checkout is currently in progress on this computer. */
	checkoutBusy?(): boolean;
}

export interface TrackerVerifyResult {
	code: number;
	output: string;
}

export type TrackerHostVerifyCommand = (run: TrackerRunReceipt) => string | undefined;

/** The dispatcher caps a launch brief states; unset values are the 480 and 45 minute defaults. */
export interface TrackerLaunchLimits {
	maxRunMinutes?: number;
	stallMinutes?: number;
}

export interface TrackerHostRunnerOptions {
	verifyCommand?: TrackerHostVerifyCommand;
	limits?: TrackerLaunchLimits;
	tmux?: TrackerTmuxAdapter;
	legacyRunDirectory?: string;
	now?: () => number;
	automaticEnabled?(): boolean;
	paused?(): boolean;
}

export interface CompletedTrackerPaneRun {
	id: number;
	itemId: string;
	cli: 'codex' | 'claude' | 'gemini';
	outcome: string | null;
	auto: string;
	attempt: number;
	sessionId: string | null;
	endedAt: number;
	itemClosed: number;
}

export interface TrackerSessionSweep {
	tmux: TrackerTmuxAdapter;
	panes: readonly WatchdogPane[];
	node: string;
	now: number;
}

export interface TrackerHostLaunchEffects {
	tmuxExecutable?: string;
	recoverDroppedSessions?: boolean;
	automaticEnabled?(): boolean;
	paused?(): boolean;
	adapter?: TrackerHostAdapterConfig;
	workerClient?: TrackerWorkerClient;
	transcriptRoots?: readonly string[];
	now?: () => number;
	ladderConfig?: TrackerLadderConfig;
	hostResources?: TrackerHostResources;
	capabilities?: TrackerWorkerCapabilityProfile;
	/** Read-only Docker daemon probe override (tests inject simulated outcomes). */
	dockerProbe?: () => DockerDaemonProbeResult | Promise<DockerDaemonProbeResult>;
	/** Read-only workflow-file push authorization probe override (tests inject synthetic evidence). */
	workflowPushProbe?: () => WorkflowPushProbeResult | Promise<WorkflowPushProbeResult>;
}
