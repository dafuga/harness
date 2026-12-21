// @harness-uid u_gvqtr5mdwv
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { TrackerJobProcessAdapter } from '../../../adapters/projects-sessions/TrackerJobProcessAdapter';
import { trackerFleetMachineStore } from '../tracker-native-runtime-service/nativeTrackerLinks';
import type { TrackerGuestAuthWriter } from '../tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { readPrivateJson, readTrackerSyncAuth, trackerSyncPort } from './trackerNodeConfig';
import type { TrackerNodeConfig } from './trackerNodeConfig.types';

// Only the owner reads model-status.md.
export function trackerNodeRouting({ role, routing }: TrackerNodeConfig, jobs: boolean) {
	const file = routing?.modelStatusFile ?? join(homedir(), 'coding', 'model-status.md');
	return { ...routing, modelStatusFile: jobs || role === 'hub' ? file : undefined };
}

/** The sampler labels agent sessions with their tmux names when it knows the executable. */
export function configuredTmux(config: TrackerNodeConfig): string | undefined {
	const effects = config.hostEffects;
	if (effects?.mode !== 'active' || !effects.launch || !('managed' in effects.launch))
		return undefined;
	return effects.launch.managed.tmux;
}

/** Box job state and receipts live beside the journal that owns the job definitions. */
export function boxJobs({ database }: TrackerNodeConfig) {
	return { jobs: new TrackerJobProcessAdapter(join(dirname(database), 'jobs')) };
}

/** A live hub backs itself up. Held and effect-free rehearsal nodes never write backups. */
export function configuredTrackerBackups(config: TrackerNodeConfig, jobs: boolean) {
	if ((!jobs && config.role !== 'hub') || config.hostEffects?.mode !== 'active') return undefined;
	const shared = join(homedir(), 'backups', 'tracker');
	return {
		directory: config.backupDirectory ?? join(shared, 'native'),
		externalDirectory: config.backupDirectory ? undefined : shared,
		stateFile: join(dirname(config.database), 'tracker-backup.json')
	};
}

export function trackerAutomaticSetting(config: TrackerNodeConfig): () => boolean {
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

export function configuredSyncResponder(config: TrackerNodeConfig, secret: string) {
	if (config.role === 'spoke' && !config.peer) return undefined;
	return {
		...readTrackerSyncAuth(config, secret),
		...(config.role === 'hub' && { machines: trackerFleetMachineStore() })
	};
}

export function configuredPhoneWrite(): TrackerNativeRuntimeOptions['phoneWrite'] {
	const device = process.env.HARNESS_TRACKER_PHONE_WRITE_DEVICE?.trim();
	const token = process.env.HARNESS_TRACKER_PHONE_WRITE_TOKEN;
	return device && token ? { device, token } : undefined;
}

export function configuredHostEffects(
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
