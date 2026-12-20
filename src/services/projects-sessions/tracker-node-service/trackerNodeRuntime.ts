// @harness-uid u_gvqtr5mdwv
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { TrackerJobProcessAdapter } from '../../../adapters/projects-sessions/TrackerJobProcessAdapter';
import { TrackerMachineSamplerAdapter } from '../../../adapters/projects-sessions/TrackerMachineSamplerAdapter';
import { planNativeLaunch } from './planNativeLaunch';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { localTrackerQuotaUsage } from '../tracker-native-runtime-service/localTrackerQuotaUsage';
import { trackerFleetMachineStore } from '../tracker-native-runtime-service/nativeTrackerLinks';
import type { TrackerGuestAuthWriter } from '../tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import {
	readPrivateJson,
	readPrivateText,
	readTrackerSyncAuth,
	trackerSyncPort
} from './trackerNodeConfig';
import type { TrackerNodeConfig } from './trackerNodeConfig.types';
import { configuredGmailWatchAdapters } from './configuredGmailWatchAdapters';
import { configuredOutgoingProvider } from './configuredOutgoingProvider';
import { trackerNodeNotifications } from './trackerNodeNotifications';
import { trackerUpstreamLink } from './trackerUpstreamLink';

export function trackerNodeRuntime(
	config: TrackerNodeConfig,
	writeGuestAuth?: TrackerGuestAuthWriter
): TrackerNativeRuntimeOptions {
	const secret = readPrivateText(config.syncSecretFile).trim();
	if (secret.length < 16) throw new TypeError('Tracker sync key is too short');
	if (config.role === 'spoke' && config.jobs) {
		if (config.node !== 'daniel-primary-mbp' || !config.upstream.nodeScoped || config.peer)
			throw new TypeError('Tracker jobs require the node-scoped primary Mac spoke');
		// Keep the data plane independent of job credentials and ownership.
		const links = spokeLinks(config, secret);
		return {
			node: config.node,
			role: 'spoke',
			links,
			hostEffectsHeld: true,
			requestedJobs: config.jobs === true ? undefined : config.jobs,
			jobs:
				config.hostEffects?.mode === 'active'
					? (owns) => jobOptions(config, secret, owns, writeGuestAuth)
					: false
		};
	}
	return nativeOptions(config, secret, writeGuestAuth);
}

function jobOptions(
	config: TrackerNodeConfig,
	secret: string,
	owns: (job: string) => boolean,
	writer?: TrackerGuestAuthWriter
) {
	const options = nativeOptions(config, secret, writer, owns);
	return {
		...options,
		ownsJob: owns,
		role: 'hub' as const,
		fleetLinks: options.links,
		links: undefined,
		syncResponder: undefined
	};
}

function nativeOptions(
	config: TrackerNodeConfig,
	secret: string,
	writeGuestAuth?: TrackerGuestAuthWriter,
	owns?: (job: string) => boolean
): TrackerNativeRuntimeOptions {
	const hostEffectsHeld = config.hostEffects?.mode === 'held';
	const ladderConfig = { autolaunch: trackerNodeRouting(config, owns?.('model-status') ?? false) };
	const ladder = ladderFrom(ladderConfig);
	return {
		node: config.node,
		role: config.role,
		...nativeEffects(config, hostEffectsHeld, writeGuestAuth, owns),
		manualLaunch: true,
		ladderConfig,
		automaticEnabled: trackerAutomaticSetting(config),
		machineSampler: new TrackerMachineSamplerAdapter(config.node, configuredTmux(config)),
		quotaUsage: localTrackerQuotaUsage,
		syncResponder: configuredSyncResponder(config, secret),
		...(config.role === 'spoke' && { links: spokeLinks(config, secret) }),
		validateModel(model) {
			parseTrackerModelSpec(String(model), ladder);
		},
		planLaunch: (fields, current, source) => planNativeLaunch(fields, current, config.node, source)
	};
}

// Only the owner reads model-status.md.
function trackerNodeRouting({ role, routing }: TrackerNodeConfig, jobs: boolean) {
	const file = routing?.modelStatusFile ?? join(homedir(), 'coding', 'model-status.md');
	return { ...routing, modelStatusFile: jobs || role === 'hub' ? file : undefined };
}

/** The sampler labels agent sessions with their tmux names when it knows the executable. */
function configuredTmux(config: TrackerNodeConfig): string | undefined {
	const effects = config.hostEffects;
	if (effects?.mode !== 'active' || !effects.launch || !('managed' in effects.launch))
		return undefined;
	return effects.launch.managed.tmux;
}

/** Box job state and receipts live beside the journal that owns the job definitions. */
function boxJobs({ database }: TrackerNodeConfig) {
	return { jobs: new TrackerJobProcessAdapter(join(dirname(database), 'jobs')) };
}

/** A live hub backs itself up. Held and effect-free rehearsal nodes never write backups. */
function configuredTrackerBackups(config: TrackerNodeConfig, jobs: boolean) {
	if ((!jobs && config.role !== 'hub') || config.hostEffects?.mode !== 'active') return undefined;
	const shared = join(homedir(), 'backups', 'tracker');
	return {
		directory: config.backupDirectory ?? join(shared, 'native'),
		externalDirectory: config.backupDirectory ? undefined : shared,
		stateFile: join(dirname(config.database), 'tracker-backup.json')
	};
}

function trackerAutomaticSetting(config: TrackerNodeConfig): () => boolean {
	const native = config.autolaunch;
	if (native) return () => native.enabled;
	const path = join(homedir(), '.config/tracker/config.json');
	let enabled = false;
	let refreshAt = 0;
	return () => {
		const now = Date.now();
		if (now < refreshAt) return enabled;
		refreshAt = now + 1000;
		try {
			const legacy = readPrivateJson(path) as { autolaunch?: { enabled?: boolean } };
			enabled = legacy.autolaunch?.enabled !== false;
		} catch (error) {
			enabled = error instanceof Error && 'code' in error && error.code === 'ENOENT';
		}
		return enabled;
	};
}

function configuredSyncResponder(config: TrackerNodeConfig, secret: string) {
	if (config.role === 'spoke' && !config.peer) return undefined;
	return {
		...readTrackerSyncAuth(config, secret),
		...(config.role === 'hub' && { machines: trackerFleetMachineStore() })
	};
}

function configuredPhoneWrite(): TrackerNativeRuntimeOptions['phoneWrite'] {
	const device = process.env.HARNESS_TRACKER_PHONE_WRITE_DEVICE?.trim();
	const token = process.env.HARNESS_TRACKER_PHONE_WRITE_TOKEN;
	return device && token ? { device, token } : undefined;
}

function configuredHostEffects(
	config: TrackerNodeConfig,
	writeGuestAuth?: TrackerGuestAuthWriter,
	owns?: (job: string) => boolean
): TrackerNativeRuntimeOptions['hostEffects'] {
	const effects = config.hostEffects;
	if (effects?.mode !== 'active') return undefined;
	const { launch, watchdog, adapter } = effects;
	return {
		launch: owns && !owns('starts') ? undefined : launch,
		watchdog: owns && !owns('chief') ? undefined : watchdog,
		workerClient: {
			node: config.node,
			role: config.role,
			apiPort: config.apiPort,
			syncPort: trackerSyncPort(config),
			writeGuestAuth
		},
		adapter: adapter && {
			...adapter,
			leaseFile: join(dirname(config.database), 'adapter-runner.lock')
		}
	};
}

function spokeLinks(config: Extract<TrackerNodeConfig, { role: 'spoke' }>, secret: string) {
	const links = [trackerUpstreamLink(config.upstream, secret, 'hub', Boolean(config.peer))];
	if (config.peer) links.push(trackerUpstreamLink(config.peer.upstream, secret, 'peer', true));
	return links;
}

function nativeEffects(
	config: TrackerNodeConfig,
	hostEffectsHeld: boolean,
	writeGuestAuth?: TrackerGuestAuthWriter,
	owns?: (job: string) => boolean
) {
	const notification = hostEffectsHeld
		? undefined
		: trackerNodeNotifications(config, Boolean(owns));

	const enabled = (job: string) => (owns ? owns(job) : config.role === 'hub');
	return {
		phoneWrite: configuredPhoneWrite(),
		backupDirectory: config.backupDirectory,
		backup: configuredTrackerBackups(config, enabled('backup')),
		notification,
		hostEffects: configuredHostEffects(config, writeGuestAuth, owns),
		hostEffectsHeld,
		// Held and effect-free rehearsal nodes never notify anyone.
		webPush:
			(!owns || owns('web-push')) && config.hostEffects?.mode === 'active'
				? { database: config.database }
				: undefined,
		outgoingProvider: !enabled('drafts')
			? undefined
			: configuredOutgoingProvider(
					config,
					{
						gmail: process.env.HARNESS_TRACKER_OUTGOING_GMAIL_BINDING,
						providers: process.env.HARNESS_TRACKER_OUTGOING_BINDINGS
					},
					Boolean(owns)
				),
		watchAdapters: configuredGmailWatchAdapters(
			config,
			process.env.HARNESS_TRACKER_GMAIL_WATCH_BINDINGS,
			Boolean(owns)
		),
		...(enabled('recurring') && notification?.webhook && { recurring: boxJobs(config) })
	};
}
