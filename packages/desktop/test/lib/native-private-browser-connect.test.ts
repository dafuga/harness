import { describe, expect, test, vi } from 'vitest';
import { CapacitorEnvironmentAdapter } from '../../src/lib/verification-evidence/select-environment/CapacitorEnvironmentAdapter';
import type {
	RemoteNativeEvents,
	RemoteNativePlugin
} from '../../src/models/development-tooling/Environment.types';

function makePlugin(withViewer = true) {
	const listeners = new Map<string, Set<(value: unknown) => void>>();
	const closeSpy = vi.fn(async () => undefined);
	const requestSpy = vi.fn(async () => ({ value: { state: 'watching' } }));
	const openSpy = vi.fn(async () => ({ sessionId: 'vs-1' }));
	const plugin: RemoteNativePlugin = {
		status: async () => ({ state: 'online', deviceId: 'dev-1', hostName: 'Box' }),
		disconnect: async () => ({ state: 'unpaired' }),
		request: async () => ({ value: null }),
		...(withViewer
			? {
					privateBrowserOpen: openSpy,
					privateBrowserRequest: requestSpy,
					privateBrowserClose: closeSpy
				}
			: {}),
		addListener: async <K extends keyof RemoteNativeEvents>(
			name: K,
			listener: (value: RemoteNativeEvents[K]) => void
		) => {
			let set = listeners.get(name);
			if (!set) {
				set = new Set();
				listeners.set(name, set);
			}
			set.add(listener as (value: unknown) => void);
			return { remove: async () => void set?.delete(listener as (value: unknown) => void) };
		}
	};
	const emit = <K extends keyof RemoteNativeEvents>(name: K, value: RemoteNativeEvents[K]) => {
		listeners.get(name)?.forEach((fn) => fn(value));
	};
	return { plugin, emit, openSpy, requestSpy, closeSpy };
}

describe('CapacitorEnvironmentAdapter native private-browser transport', () => {
	test('omits connectPrivateBrowser when plugin does not expose viewer methods', () => {
		const { plugin } = makePlugin(false);
		const env = new CapacitorEnvironmentAdapter({ plugin, account: undefined }).connect();
		expect(env.connectPrivateBrowser).toBeUndefined();
	});

	test('wires open, request, close, code, and lost events through native plugin', async () => {
		const { plugin, emit, openSpy, requestSpy, closeSpy } = makePlugin(true);
		const env = new CapacitorEnvironmentAdapter({ plugin, account: undefined }).connect();
		expect(env.connectPrivateBrowser).toBeDefined();

		const codes: (string | undefined)[] = [];
		const lost = vi.fn();
		const abort = new AbortController();
		const peer = await env.connectPrivateBrowser!(
			{ hostId: 'a'.repeat(40), sessionId: 'tab-1' },
			{ code: (c) => codes.push(c), lost, signal: abort.signal }
		);
		expect(openSpy).toHaveBeenCalledWith({ hostId: 'a'.repeat(40) });

		emit('privateBrowserCode', { sessionId: 'vs-1', code: '482910' });
		expect(codes).toEqual(['482910']);

		const reply = await peer.request('browserStatus', {});
		expect(requestSpy).toHaveBeenCalledWith({
			sessionId: 'vs-1',
			method: 'browserStatus',
			input: {}
		});
		expect(reply).toEqual({ state: 'watching' });

		emit('privateBrowserLost', { sessionId: 'vs-1' });
		expect(lost).toHaveBeenCalledTimes(1);

		peer.close();
		expect(closeSpy).not.toHaveBeenCalled();
	});

	test('closes native viewer session when close() is called explicitly', async () => {
		const { plugin, closeSpy } = makePlugin(true);
		const env = new CapacitorEnvironmentAdapter({ plugin, account: undefined }).connect();
		const peer = await env.connectPrivateBrowser!(
			{ hostId: 'b'.repeat(40), sessionId: 'tab-2' },
			{ code: () => {}, lost: () => {}, signal: new AbortController().signal }
		);
		peer.close();
		expect(closeSpy).toHaveBeenCalledWith({ sessionId: 'vs-1' });
	});
});
