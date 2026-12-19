// @harness-uid u_bl6xl2h4a3
import { TrackerHostProcessAdapter } from '../../../adapters/projects-sessions/TrackerHostProcessAdapter';
import { trackerManagedHostLauncher } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type {
	TrackerHostLaunchConfig,
	TrackerWorkerClient
} from './nativeTrackerHostEffects.types';
import type {
	ClaudeStartupFailure,
	TrackerHostLaunchPort,
	TrackerHostSession,
	TrackerHostStartRequest,
	TrackerHostTarget
} from './trackerHostLaunch.types';
import type { TrackerReservedStart } from '../TrackerDispatchSchedulerService.types';
import { hostInventory, hostStart } from './trackerHostLaunchSchema';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type {
	TrackerDispatchEvent,
	TrackerRunReceipt
} from '../../agents-providers/TrackerDispatcherService.types';

export function trackerHostLaunchPort(
	config: TrackerHostLaunchConfig,
	client?: TrackerWorkerClient,
	transcriptRoots?: readonly string[]
): TrackerHostLaunchPort {
	if ('managed' in config) {
		if (!client)
			throw new TypeError('Tracker managed launcher needs the verified local client address');
		return trackerManagedHostLauncher(config.managed, {
			client,
			transcriptRoots,
			maxRunMinutes: config.maxRunMinutes
		});
	}
	const driver = new TrackerHostProcessAdapter(config.driver);
	return {
		async inspect(input, signal) {
			return hostInventory.parse(await driver.request('inspect', input, signal));
		},
		async start(input, signal) {
			return hostStart.parse(await driver.request('start', input, signal));
		}
	};
}

/** Counters come from a scan of every transcript, so read them only when the run can end. */
export async function withTrackerRunUsage(
	event: TrackerDispatchEvent | undefined,
	{
		driver,
		run,
		items
	}: {
		driver: TrackerHostLaunchPort;
		run: TrackerRunReceipt;
		items: TrackerItemReadRepository;
	},
	signal: AbortSignal
): Promise<TrackerDispatchEvent | undefined> {
	if (event?.type !== 'monitor' || run.cli === 'none' || !driver.readUsage) return event;
	if (event.session === 'live' && event.exitCode == null && itemActive(items, run.item_id))
		return event;
	// Optional final counters must not consume the dispatch deadline and leave a run open.
	signal.throwIfAborted();
	const stop = new AbortController();
	const scan = AbortSignal.any([signal, stop.signal]);
	const timeout = globalThis.setTimeout(() => stop.abort(), 5000);
	const cancelled = new Promise<undefined>((resolve) => {
		scan.addEventListener('abort', () => resolve(undefined), { once: true });
	});
	try {
		const usage = await Promise.race([cancelled, driver.readUsage(run, scan)]);
		signal.throwIfAborted();
		return usage ? { ...event, usage } : event;
	} catch {
		signal.throwIfAborted();
		return event;
	} finally {
		globalThis.clearTimeout(timeout);
		stop.abort();
	}
}

function itemActive(items: TrackerItemReadRepository, id: string) {
	const status = trackerItemStatus(items, id);
	return status === 'open' || status === 'in_progress';
}

export function trackerItemStatus(items: TrackerItemReadRepository, id: string): string | null {
	try {
		return items.getStored(id).status;
	} catch {
		return null;
	}
}

export async function startTrackerHost(
	driver: TrackerHostLaunchPort,
	input: {
		node: string;
		route: TrackerHostTarget;
		reservation: TrackerReservedStart;
		brief: string;
		cpuBudget?: number;
		sessionName?: string;
		resume?: TrackerHostStartRequest['resume'];
		checkout?: TrackerHostStartRequest['checkout'];
	},
	signal: AbortSignal
): Promise<TrackerDispatchEvent | undefined> {
	const {
		node,
		route,
		reservation: { run, key, selection },
		brief,
		cpuBudget,
		sessionName,
		resume,
		checkout
	} = input;
	const result = await driver.start(
		{
			node,
			itemId: run.item_id,
			runId: run.id,
			key,
			selection,
			brief,
			...route,
			backend: trackerRouteBackend(route),
			queuedAt: run.queued_at,
			...(cpuBudget && { cpuBudget }),
			...(resume && { resume }),
			...(checkout && { checkout }),
			sessionName
		},
		signal
	);
	if (result.status === 'rejected')
		return { type: 'startup-failed', reason: startupReason(result.reason, result.detail) };
	if (
		result.status === 'started' &&
		result.session.key === key &&
		result.session.itemId === run.item_id &&
		!result.session.legacyRunId
	)
		return trackerHostStartupEvent(result.session);
	return undefined;
}

export function trackerRouteBackend(route: TrackerHostTarget): 'native' | 'docker' {
	return route.platform === 'macos' || ('nativeBackend' in route && route.nativeBackend === true)
		? 'native'
		: 'docker';
}

export function trackerHostStartupEvent(
	session: TrackerHostSession | undefined
): TrackerDispatchEvent | undefined {
	if (!session) return undefined;
	return session.startupFailure
		? {
				type: 'startup-failed',
				reason: startupReason(session.startupFailure, session.diagnostic)
			}
		: { type: 'session', session };
}

function startupReason(failure?: ClaudeStartupFailure, detail?: string) {
	const reason = failure
		? claudeStartupMessage[failure]
		: 'Tracker host declined the reserved launch';
	return detail ? `${reason} (${detail})` : reason;
}

const claudeStartupMessage: Record<ClaudeStartupFailure, string> = {
	'claude-sign-in': 'Sign in to Claude Code on the target host before relaunching.',
	'claude-auth-unverified': 'Claude Code authentication could not be verified on the target host.',
	'claude-onboarding': 'Complete Claude Code onboarding on the target host before relaunching.',
	'claude-trust':
		'Trust this project folder in Claude Code on the target host (run claude once in the repository and accept the trust prompt) before relaunching.',
	'claude-not-ready': 'Claude Code did not reach its composer on the target host.'
};
