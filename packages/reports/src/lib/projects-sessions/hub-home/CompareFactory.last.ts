import { z } from 'zod';
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { CompareKey, CompareLastUsedStore } from './CompareFactory.types';
import type { HubScopeStore } from './hubScope.types';

const saved = z.record(
	z.string(),
	z.object({
		leftKey: z.custom<CompareKey>((key) => typeof key === 'string'),
		revision: z.string()
	})
);
const device = rememberOnDevice({ format: 'json' });
const key = 'harness.hub.lastCompared';

/** The versions compared last on this device, for `readLastComparison`; empty if unusable. */
export function loadLastCompared(store?: HubScopeStore): CompareLastUsedStore {
	const parsed = saved.safeParse(device.read(() => store ?? localStorage, key));
	return parsed.success ? parsed.data : {};
}

/** Keeps the store that `recordLastComparison` returned. */
export function keepLastCompared(value: CompareLastUsedStore, store?: HubScopeStore): boolean {
	return device.write(() => store ?? localStorage, key, value);
}
