import { vi } from 'vitest';
import { CapacitorEnvironmentAdapter } from '../../src/adapters/CapacitorEnvironmentAdapter';
import type {
	RemoteNativePlugin,
	RemoteNativeStatus
} from '../../src/models/development-tooling/Environment.types';
import type { Listener } from './capacitor-environment.test.types';

export const unpaired: RemoteNativeStatus = {
	state: 'unpaired',
	origin: null,
	host: null,
	device: null,
	grant: null,
	reason: null,
	lastOnlineAt: null
};

export const online: RemoteNativeStatus = {
	...unpaired,
	state: 'online',
	host: { id: 'a1'.repeat(20), name: 'Studio Mac' },
	device: { id: 'd'.repeat(40), name: 'Ada iPhone' },
	grant: { projects: [], agents: false },
	methods: ['listProjects', 'snapshot']
};

/** The native plugin with only the calls the overview reads: status, requests and status listeners. */
export function native(first: RemoteNativeStatus = unpaired) {
	const listeners = new Map<string, Listener>();
	const plugin = {
		status: vi.fn(async () => first),
		request: vi.fn(),
		addListener: vi.fn(async (name: string, listener: Listener) => {
			listeners.set(name, listener);
			return { remove: async () => {} };
		})
	};
	const emit = (name: string, value: unknown) => listeners.get(name)?.(value as never);
	const plugged = { plugin: plugin as unknown as RemoteNativePlugin };
	return { plugin, emit, environment: new CapacitorEnvironmentAdapter(plugged).connect() };
}

export const owner = signedInAs('daniel', 'Daniel');

export const ready = { status: 'ready', projects: [], machines: [], liveSessions: 0 };
export const denial = { error: 'permission-denied' };

/** The account status of another signed-in person, as the native plugin reports it after a switch. */
export function signedInAs(id: string, name: string) {
	return {
		configured: true,
		state: 'signed-in',
		actor: { id: `google:${id}`, name, email: `${id}@example.invalid` }
	} as never;
}

export function replyOf(status: number, body: unknown) {
	return { status, contentType: 'application/json', data: btoa(JSON.stringify(body)) };
}

/** This phone's own account, with one answer per request and a status that names its person. */
export function accountOf(request = vi.fn(async () => replyOf(200, ready)), state: object = owner) {
	return {
		status: vi.fn(async () => state as never),
		connect: vi.fn(async () => state as never),
		disconnect: vi.fn(async () => ({ configured: true, state: 'signed-out' as const })),
		request
	};
}

/** A phone in the given pairing state with its account known, read through the bridge the page sees. */
export async function phoneWith(state: RemoteNativeStatus, account = accountOf()) {
	const f = native(state);
	const environment = new CapacitorEnvironmentAdapter({
		plugin: f.plugin as unknown as RemoteNativePlugin,
		account
	}).connect();
	environment.phone!.onStatus(() => undefined);
	await environment.phone!.status();
	await environment.bridge!.hostedStatus!();
	return {
		...f,
		account,
		bridge: environment.bridge!,
		outgoing: environment.trackerHome?.outgoing
	};
}
