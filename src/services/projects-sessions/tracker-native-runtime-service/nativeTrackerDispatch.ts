// @harness-uid u_bl6xl2h4a3
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { ensureAutoCheckerItem, isReadyForCheckText } from './trackerAutoCheck';
import { chooseTrackerFleetHost } from './composeTrackerFleet';
import type { PeerStarts, TrackerFleetRuntime } from './nativeTrackerDispatch.types';
import { trackerAreaCommands } from './trackerAreaCommands';
import { areaDispatchServices, trackerAreaDispatch } from './trackerAreaDispatch';
import { ensureTrackerRunSchema } from '../../../repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { adapterFailover } from './trackerAdapterFailover';
import { TrackerDispatchRepository } from '../../../repositories/projects-sessions/TrackerDispatchRepository';
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';
import {
	automaticEnabled,
	canonicalNode,
	mayScheduleHere
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { previewDueLaunch } from '../../agents-providers/tracker-dispatcher-service/launchIntent';
import type {
	TrackerDispatchPolicy,
	TrackerDuePolicy
} from '../../agents-providers/TrackerDispatcherService.types';
import { TrackerDispatchSchedulerService } from '../TrackerDispatchSchedulerService';
import type {
	TrackerDuePreviewPolicy,
	TrackerNativeRuntimeOptions
} from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { liveTrackerDuePolicy } from './nativeTrackerDuePolicy';
import { grantsDelegation } from './trackerDueDelegation';
import { spokeAutomaticPermit, spokeGrant } from './trackerHubPermits';

export function composeTrackerDispatch(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions,
	fleet?: TrackerFleetRuntime
) {
	if (!options.dispatch) {
		if (options.syncResponder || options.links?.length) ensureTrackerRunSchema(store.database);
		return emptyDispatch(store, options);
	}
	return nativeDispatch(store, { ...options, dispatch: options.dispatch }, fleet);
}

function emptyDispatch(store: TrackerPersistenceService, options: TrackerNativeRuntimeOptions) {
	return {
		coordination: trackerAreaCommands(store, options).commands,
		dispatch: undefined,
		scheduler: undefined,
		permitAutomatic: undefined,
		permitDue: undefined,
		duePreview: {
			timeZone: options.timeZone ?? trackerTimeZone,
			due: () => liveTrackerDuePolicy(store, { enabled: false, paused: false }, options.role)
		} satisfies TrackerDuePreviewPolicy
	};
}

function nativeDispatch(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions & {
		dispatch: NonNullable<TrackerNativeRuntimeOptions['dispatch']>;
	},
	fleet?: TrackerFleetRuntime
) {
	const { due, sessions, runner, scheduleDue, grant: configuredGrant } = options.dispatch;
	const { now = Date.now, role } = options;
	const policy = nativeDispatchPolicy(store, options, options.dispatch.policy, fleet);
	const duePolicy = due && (() => liveTrackerDuePolicy(store, due(), role));
	const repository = new TrackerDispatchRepository(store, {
		policy,
		due: duePolicy,
		sessions,
		now
	});
	const guarded = nativeAreaServices(store, options, repository, { policy, runner });
	const grant =
		configuredGrant ??
		spokeGrant(store, options, (itemId) => {
			const { item, due: current } = repository.readSnapshot(itemId);
			return Boolean(item && current && mayScheduleHere(item, current, policy));
		});
	const permits = dispatchPermits(repository, {
		store,
		options,
		policy,
		machines: fleet?.machines
	});
	return {
		coordination: guarded.coordination,
		dispatch: guarded.dispatch,
		permitAutomatic: permits.hubAutomatic,
		permitDue: permits.permitDue,
		duePreview: configuredDuePreview(repository, policy, { duePolicy, scheduleDue }),
		scheduler: new TrackerDispatchSchedulerService(repository, guarded.dispatch, {
			runner: guarded.runner,
			scheduleDue,
			policy,
			grant,
			permitAutomatic: permits.automatic,
			alternateAdapterHost: role === 'hub' ? adapterFailover(options, now) : undefined
		})
	};
}

function nativeDispatchPolicy(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions,
	supplied: NonNullable<TrackerNativeRuntimeOptions['dispatch']>['policy'],
	fleet?: TrackerFleetRuntime
) {
	const { node, now = Date.now, role } = options;
	const items = new TrackerItemReadRepository(store.database, now);
	const policy: TrackerDispatchPolicy = {
		...supplied,
		node,
		now,
		hub: role === 'hub',
		allowDelegatedAdapterDue: role === 'spoke' && Boolean(options.links?.length),
		automaticEnabled: supplied.automaticEnabled ?? options.automaticEnabled,
		mapPriority: supplied.mapPriority ?? options.ladderConfig?.autolaunch?.mapPriority,
		onFinalReport:
			supplied.onFinalReport ??
			((itemId, reason) => {
				if (isReadyForCheckText(reason))
					ensureAutoCheckerItem(store, items, itemId, {
						now: now(),
						reason,
						modelStatusFile: options.ladderConfig?.autolaunch?.modelStatusFile
					});
			})
	};
	if (fleet)
		policy.chooseHost = chooseTrackerFleetHost(
			{ ...policy },
			{
				machines: fleet.machines,
				now,
				samples: () => fleet.fleetSamples?.() ?? []
			}
		);
	return policy;
}

function dispatchPermits(
	repository: TrackerDispatchRepository,
	{
		store,
		options,
		policy,
		machines
	}: {
		store: TrackerPersistenceService;
		options: TrackerNativeRuntimeOptions;
		policy: TrackerDispatchPolicy;
		machines?: PeerStarts;
	}
) {
	const localPermit = () =>
		automaticEnabled(policy) && repository.launches.reserveAutomaticSlot(policy.now());
	if (options.role === 'spoke')
		return { automatic: spokeAutomaticPermit(store, options, localPermit) ?? localPermit };
	return {
		automatic: localPermit,
		hubAutomatic: localPermit,
		// A due start also needs a fresh, healthy memory and storage reading from a peer that reports its resources.
		permitDue: (id: string, token: string, target: string) =>
			!machines?.peerStartHold(canonicalNode(target, policy)) &&
			grantsDelegation(repository.readSnapshot(id), { token, target }, policy)
	};
}

function configuredDuePreview(
	repository: TrackerDispatchRepository,
	policy: TrackerDispatchPolicy,
	{ duePolicy, scheduleDue }: { duePolicy?: () => TrackerDuePolicy; scheduleDue?: boolean }
): TrackerDuePreviewPolicy {
	const due = () => {
		const enabled = scheduleDue === true && automaticEnabled(policy);
		const current = duePolicy?.();
		return {
			...current,
			enabled: enabled && current?.enabled === true,
			adapterDue: enabled && current?.adapterDue === true,
			paused: current?.paused ?? false
		};
	};
	return {
		timeZone: policy.timezone,
		due,
		preview: (id) =>
			previewDueLaunch({ ...repository.readSnapshot(id), due: due() }, policy, policy.now())
	};
}

function nativeAreaServices(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions,
	repository: TrackerDispatchRepository,
	{
		policy,
		runner
	}: {
		policy: TrackerDispatchPolicy;
		runner: NonNullable<TrackerNativeRuntimeOptions['dispatch']>['runner'];
	}
) {
	const guard = options.hostEffects?.launch && trackerAreaDispatch(store, options);
	return {
		...areaDispatchServices(repository, policy, guard, runner),
		coordination: guard?.commands ?? trackerAreaCommands(store, options).commands
	};
}
