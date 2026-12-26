import { z } from 'zod';
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { CompareKey, CompareLastUsedStore } from './CompareFactory.types';
import type { CompareSourcesSuccess } from './CompareFactory.adapter.types';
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

/** Device storage cannot introduce a comparison target absent from this project's sources. */
export function listedComparison(
	key: CompareKey | null,
	source: Pick<CompareSourcesSuccess, 'environments' | 'builds' | 'prototypeVersions'>
): CompareKey | null {
	if (!key) return null;
	const listed =
		source.environments.some((row) => key === `e:${row.id}`) ||
		source.builds.some((row) => key === `b:${row.version}`) ||
		source.prototypeVersions.some((row) => key === `p:${row.planId}:${row.revision ?? row.version}`);
	return listed ? key : null;
}
