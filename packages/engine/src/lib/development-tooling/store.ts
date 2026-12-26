import type { ResourceSettings } from './store.types';
// The same observable snapshot for design seeds, an authorized reader, and a validated local copy.
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { OpenDeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
import { writable } from 'svelte/store';
import type { Scope, Snapshot } from './contracts';

const cache = rememberOnDevice({ format: 'json' });
export function resource<T>(settings: ResourceSettings<T>) {
	const state = writable<Snapshot<T>>(loading());
	let generation = 0;
	function clear() {
		generation++;
		state.set(loading());
	}
	const cacheKey = scopeKey(settings.dataset, settings.version);
	function seed(scope: Scope, value: unknown) {
		generation++;
		if (!settings.authorize(scope)) {
			state.set({ status: 'refused', data: null });
			return;
		}
		const data = settings.validate(value);
		cache.write(settings.open, cacheKey(scope), data);
		state.set({ status: 'ready', data });
	}
	async function load(scope: Scope, read?: () => Promise<unknown>) {
		clear();
		const ticket = generation;
		const allowed = () => settings.authorize(scope);
		if (!allowed()) {
			state.set({ status: 'refused', data: null });
			return;
		}
		const key = cacheKey(scope);
		if (!read) {
			state.set(offlineSnapshot(settings.open, key, settings.validate));
			return;
		}
		try {
			const value = await read();
			if (ticket !== generation) return;
			if (!allowed()) {
				state.set(refused(settings.open, key));
				return;
			}
			const data = settings.validate(value);
			cache.write(settings.open, key, data);
			state.set({ status: 'ready', data });
		} catch (error) {
			if (ticket !== generation) return;
			if (!allowed() || (error instanceof Error && error.message.startsWith('Refused:'))) {
				state.set(refused(settings.open, key));
				return;
			}
			state.set({ status: 'unavailable', data: null });
		}
	}
	return { subscribe: state.subscribe, seed, load, clear };
}

function offlineSnapshot<T>(
	open: OpenDeviceStore,
	key: string,
	validate: (raw: unknown) => T
): Snapshot<T> {
	// Only an explicit offline policy can read a stale snapshot.
	const local = cache.read(open, key);
	if (local !== null) {
		try {
			const data = validate(local);
			return { status: 'offline', data };
		} catch {
			cache.write(open, key, null);
		}
	}
	return { status: 'unavailable', data: null };
}
function scopeKey(dataset: string, version: number) {
	return ({ source, owner, workspace }: Scope) =>
		JSON.stringify([dataset, version, source, owner, workspace]);
}

function loading(): Snapshot<never> {
	return { status: 'loading', data: null };
}
function refused(open: OpenDeviceStore, key: string): Snapshot<never> {
	cache.write(open, key, null);
	return { status: 'refused', data: null };
}
