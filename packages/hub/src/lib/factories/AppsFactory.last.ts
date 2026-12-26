import { z } from 'zod';
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { DeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
import { recordLastUsedEnvironment } from './AppsFactory';
import { normAppsEnv } from './AppsServerFactory';
import type { AppsLastUsedStore } from './AppsFactory.types';

const saved = z.record(z.string(), z.object({ environmentId: z.string(), revision: z.string() }));
const device = rememberOnDevice({ format: 'json' });
const key = 'harness.hub.lastEnvironment';

/** The environments used last on this device, per project; empty if unusable. */
export function loadLastEnvironments(open: () => DeviceStore | null): AppsLastUsedStore {
	const parsed = saved.safeParse(device.read(open, key));
	return parsed.success ? parsed.data : {};
}

/** Keeps the store that `recordLastUsedEnvironment` returned. */
export function keepLastEnvironments(
	value: AppsLastUsedStore,
	open: () => DeviceStore | null
): boolean {
	return device.write(open, key, value);
}

/** A device preference can only select a current, server-listed environment. */
export function restoredEnvironment(
	store: AppsLastUsedStore | undefined,
	projectId: string,
	revision: string,
	environments: readonly { environment: string }[]
) {
	const last = store?.[projectId];
	if (!last || last.revision !== revision) return undefined;
	return environments.find((entry) => normAppsEnv(entry.environment) === last.environmentId)
		?.environment;
}

/** Record a confirmed viewer selection, preserving other projects and skipping replays. */
export function rememberEnvironment(
	projectId: string,
	environmentId: string,
	revision: string,
	open: () => DeviceStore | null
) {
	const next = recordLastUsedEnvironment(loadLastEnvironments(open), {
		projectId,
		environmentId,
		expectedRevision: revision,
		currentRevision: revision,
		authorized: true
	});
	if (next.saved && !next.replayed) keepLastEnvironments(next.store, open);
}
