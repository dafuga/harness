// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import type { TrackerLadderConfig } from '../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerDispatcherService } from '../agents-providers/TrackerDispatcherService';
import type { TrackerDispatchSchedulerService } from './TrackerDispatchSchedulerService';
import { TrackerRunReadRepository } from '../../repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerRecurringRepository } from '../../repositories/projects-sessions/TrackerRecurringRepository';
import { composeTrackerBackups } from './tracker-backup-service/composeTrackerBackups';
import type { TrackerAdapterPollService } from './TrackerAdapterPollService';
import type { TrackerHubSyncService } from './TrackerHubSyncService';
import { composeOutgoingDrafts } from './tracker-native-runtime-service/composeOutgoingDrafts';
import { TrackerLocalApiService } from './TrackerLocalApiService';
import type {
	TrackerDuePreviewPolicy,
	TrackerNativeRuntimeOptions
} from './TrackerNativeRuntimeService.types';
import { TrackerNotificationService } from './TrackerNotificationService';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type { TrackerSpokeLoopService } from './TrackerSpokeLoopService';
import { TrackerRecurringService } from './TrackerRecurringService';
import { trackerAutolaunchAdmin } from './tracker-native-runtime-service/trackerAutolaunchAdmin';
import { composeTrackerResponder } from './tracker-native-runtime-service/composeTrackerResponder';
import { composeTrackerRecurrence } from './tracker-native-runtime-service/composeTrackerRecurrence';
import { composeTrackerIgnoreExpiry } from './tracker-native-runtime-service/composeTrackerIgnoreExpiry';
import { composeTrackerWebPush } from './tracker-native-runtime-service/composeTrackerWebPush';
import { configuredHostAdapter } from './tracker-native-runtime-service/trackerHostAdapter';
import { composeTrackerMapProgress } from './tracker-map-progress-service/composeTrackerMapProgress';
import {
	configuredHostWatchdog,
	type trackerHostWatchdog
} from './tracker-native-runtime-service/trackerHostWatchdog';
import { configuredHostDispatch } from './tracker-native-runtime-service/trackerHostLaunch';
import { composeTrackerDispatch } from './tracker-native-runtime-service/nativeTrackerDispatch';
import {
	composeTrackerLinks,
	trackerSpokeStatus
} from './tracker-native-runtime-service/nativeTrackerLinks';
import { TrackerMachineService } from './TrackerMachineService';
import { composeTrackerFleet } from './tracker-native-runtime-service/composeTrackerFleet';
import { openTrackerReviewStore } from './tracker-native-runtime-service/openTrackerReviewStore';
import {
	composeItemApi,
	composeNotifications,
	validateLinks
} from './tracker-native-runtime-service/composeNativeRuntime';

export class TrackerNativeRuntimeService {
	readonly outgoingDrafts: ReturnType<typeof composeOutgoingDrafts>;
	readonly role: 'hub' | 'spoke';
	readonly coordination: ReturnType<typeof composeTrackerDispatch>['coordination'];
	readonly dispatch?: TrackerDispatcherService;
	readonly scheduler?: TrackerDispatchSchedulerService;
	readonly permitDue?: (id: string, token: string, target: string) => boolean;
	readonly permitAutomatic?: () => boolean;
	readonly duePreview: TrackerDuePreviewPolicy;
	readonly backups: ReturnType<typeof composeTrackerBackups>;
	readonly ladderConfig?: TrackerLadderConfig;
	readonly store: TrackerPersistenceService;
	readonly items: TrackerLocalApiService;
	readonly notifications?: TrackerNotificationService;
	readonly webPush?: ReturnType<typeof composeTrackerWebPush>;
	readonly adapter?: TrackerAdapterPollService;
	readonly maps?: ReturnType<typeof composeTrackerMapProgress>;
	readonly watchdog?: ReturnType<typeof trackerHostWatchdog>;
	readonly hostEffectsHeld: boolean;
	readonly sync?: TrackerHubSyncService;
	readonly recurring?: TrackerRecurringService;
	readonly ignoreExpiry?: () => void;
	readonly telemetry?: (signal: AbortSignal) => Promise<void>;
	readonly fleetSamples?: () => readonly unknown[];
	readonly machines: TrackerMachineService;
	readonly now: () => number;
	private readonly links: TrackerSpokeLoopService[];
	constructor(database: SqliteDatabase, options: TrackerNativeRuntimeOptions) {
		validateLinks(options);
		const { node, now = Date.now, hostEffects, role } = options;
		const store = (this.store = openTrackerReviewStore(database, options, now));
		this.role = role;
		this.ladderConfig = options.ladderConfig;
		this.now = now;
		this.hostEffectsHeld = options.hostEffectsHeld === true;
		const runs = new TrackerRunReadRepository(database, node);
		this.machines = new TrackerMachineService(store, { now, sampler: options.machineSampler });
		this.notifications = composeNotifications(store, options);
		this.webPush = composeTrackerWebPush(store, options);
		const recurring = composeTrackerRecurrence(store, options, this.notifications);
		this.recurring = recurring?.worker;
		this.ignoreExpiry = composeTrackerIgnoreExpiry(store, options);
		this.links = composeTrackerLinks(store, options);
		this.adapter = configuredHostAdapter(store, runs, options, this.now);
		this.maps = composeTrackerMapProgress(store, this.adapter);
		const configured =
			options.dispatch ?? configuredHostDispatch(store, hostEffects, { ...options, now: this.now });
		const dispatch =
			configured && options.guardDispatch ? options.guardDispatch(configured) : configured;
		const composed = composeTrackerDispatch(store, { ...options, dispatch }, this);
		this.coordination = composed.coordination;
		({ dispatch: this.dispatch, scheduler: this.scheduler } = composed);
		({ permitDue: this.permitDue, permitAutomatic: this.permitAutomatic } = composed);
		this.duePreview = composed.duePreview;
		const fleet = composeTrackerFleet(runs, { ...options, dispatch }, this);
		({ tick: this.telemetry, samples: this.fleetSamples } = fleet);
		this.outgoingDrafts = composeOutgoingDrafts(store, options);
		this.watchdog = configuredHostWatchdog(this, hostEffects, options.automaticEnabled);
		this.items = composeItemApi(this, runs, fleet.apiOptions(options), { recurring, dispatch });
		this.backups = composeTrackerBackups(this, options);
		this.sync = composeTrackerResponder(this, runs, fleet.syncOptions, composed);
	}
	get admin() {
		return trackerAutolaunchAdmin(this.store, this);
	}

	spokeConnected(): boolean {
		return this.links.some(({ kind, connected }) => kind === 'hub' && connected);
	}
	spokeStatus() {
		return trackerSpokeStatus(this.links);
	}
	kickLinks(): void {
		for (const link of this.links) link.kick();
	}

	/** The service owner awaits shutdown before closing the SQLite handle. */
	async runLinks(signal: AbortSignal): Promise<void> {
		const controller = new AbortController();
		const lifetime = AbortSignal.any([signal, controller.signal]);
		const links = this.links.map((link) => link.run(lifetime));
		try {
			await Promise.all(links);
		} finally {
			controller.abort();
			await Promise.allSettled(links);
		}
	}
}

export {
	TrackerLocalApiService,
	TrackerNotificationService,
	type TrackerPersistenceService,
	TrackerRecurringRepository,
	TrackerRecurringService
};
