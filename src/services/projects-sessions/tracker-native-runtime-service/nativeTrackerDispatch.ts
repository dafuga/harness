// @harness-uid u_bl6xl2h4a3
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
import { liveTrackerDuePolicy, trackerAutolaunchPaused } from './nativeTrackerDuePolicy';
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
	const policy = nativeDispatchPolicy(options, options.dispatch.policy, fleet);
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
		machines: fleet?.machines,
		duePolicy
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
			releaseAutomaticSlot: permits.releaseAutomaticSlot,
			alternateAdapterHost: role === 'hub' ? adapterFailover(options, now) : undefined
		})
	};
}

function nativeDispatchPolicy(
	options: TrackerNativeRuntimeOptions,
	supplied: NonNullable<TrackerNativeRuntimeOptions['dispatch']>['policy'],
	fleet?: TrackerFleetRuntime
) {
	const { node, now = Date.now, role } = options;
	const policy: TrackerDispatchPolicy = {
		...supplied,
		node,
		now,
		hub: role === 'hub',
		allowDelegatedAdapterDue: role === 'spoke' && Boolean(options.links?.length),
		automaticEnabled: supplied.automaticEnabled ?? options.automaticEnabled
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
		machines,
		duePolicy
	}: {
		store: TrackerPersistenceService;
		options: TrackerNativeRuntimeOptions;
		policy: TrackerDispatchPolicy;
		machines?: PeerStarts;
		duePolicy?: () => TrackerDuePolicy;
	}
) {
	const localSlots = new Map<string, number>();
	const reserveLocalSlot = (id?: string, token?: string) => {
		if (
			!automaticEnabled(policy) ||
			trackerAutolaunchPaused(store, options.role) ||
			duePolicy?.().paused
		)
			return false;
		const at = policy.now();
		if (!repository.launches.reserveAutomaticSlot(at)) return false;
		if (id && token) localSlots.set(`${id}:${token}`, at);
		return true;
	};
	const releaseAutomaticSlot = (id: string, token: string) => {
		const key = `${id}:${token}`;
		const at = localSlots.get(key);
		if (at === undefined) return;
		localSlots.delete(key);
		repository.launches.releaseAutomaticSlot(at);
	};
	const localPermit = () => reserveLocalSlot();
	const schedulerLocalPermit = (id: string, token: string) => reserveLocalSlot(id, token);
	if (options.role === 'spoke')
		return {
			automatic: spokeAutomaticPermit(store, options, localPermit) ?? schedulerLocalPermit,
			releaseAutomaticSlot
		};
	return {
		automatic: schedulerLocalPermit,
		hubAutomatic: localPermit,
		releaseAutomaticSlot,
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
