// The same observable snapshot for design seeds, an authorized reader, and a validated local copy.
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { OpenDeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
import { writable } from 'svelte/store';
import type { Scope, Snapshot } from './contracts.ts';

const cache = rememberOnDevice({ format: 'json' });
export function resource<T>(settings: {
	dataset: string;
	version: number;
	open: OpenDeviceStore;
	validate: (raw: unknown) => T;
	authorize: (scope: Scope) => boolean;
}) {
	const state = writable<Snapshot<T>>({ status: 'loading', data: null });
	let generation = 0;
	function clear() {
		generation++;
		state.set({ status: 'loading', data: null });
	}
	const cacheKey = ({ source, owner, workspace }: Scope) =>
		JSON.stringify([settings.dataset, settings.version, source, owner, workspace]);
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
		function refuse() {
			cache.write(settings.open, key, null);
			state.set({ status: 'refused', data: null });
		}
		if (!read) {
			// Only an explicit offline policy can read a stale snapshot.
			const local = cache.read(settings.open, key);
			if (local !== null) {
				try {
					const data = settings.validate(local);
					state.set({ status: 'offline', data });
					return;
				} catch {
					cache.write(settings.open, key, null);
				}
			}
			state.set({ status: 'unavailable', data: null });
			return;
		}
		try {
			const value = await read();
			if (ticket !== generation) return;
			if (!allowed()) {
				refuse();
				return;
			}
			const data = settings.validate(value);
			cache.write(settings.open, key, data);
			state.set({ status: 'ready', data });
		} catch (error) {
			if (ticket !== generation) return;
			if (!allowed() || (error instanceof Error && error.message.startsWith('Refused:'))) {
				refuse();
				return;
			}
			state.set({ status: 'unavailable', data: null });
		}
	}
	return { subscribe: state.subscribe, seed, load, clear };
}
