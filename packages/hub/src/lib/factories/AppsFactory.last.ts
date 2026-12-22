import { z } from 'zod';
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { DeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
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
