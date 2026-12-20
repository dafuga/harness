import { expect, test, vi } from 'vitest';
import { HostedHttpAdapter } from '../../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../../src/adapters/networking-security/NativeSessionAdapter';
import { NativeAuthService } from '../../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import type {
	AccountNativePlugin,
	AccountNativeStatus
} from '../../src/models/development-tooling/Environment.types';

const origin = 'https://harness.example.invalid';
const cred = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };

test('Capacitor and Electron expose projectPreviewHost only while signed in with a valid hostname', async () => {
	let statusReply: Record<string, unknown> = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' },
		projectPreviewHost: 'Hub.Example.Test'
	};
	const plugin: AccountNativePlugin = {
		status: async () => statusReply as unknown as AccountNativeStatus,
		connect: async () => statusReply as unknown as AccountNativeStatus,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async () => ({ status: 200, contentType: 'application/json', data: btoa('{}') })
	};
	const bridge = new CapacitorAccountAdapter({ plugin }).connect();
	expect(bridge.projectPreviewHost).toBeUndefined();
	await bridge.hostedStatus!();
	expect(bridge.projectPreviewHost).toBe('hub.example.test');
	statusReply = { ...statusReply, projectPreviewHost: 'https://evil.example/path' };
	await bridge.hostedStatus!();
	expect(bridge.projectPreviewHost).toBeUndefined();
	statusReply = { ...statusReply, projectPreviewHost: 'hub.example.test' };
	await bridge.hostedStatus!();
	await bridge.disconnectHosted!();
	expect(bridge.projectPreviewHost).toBeUndefined();

	const store = {
		generation: 1,
		available: () => true,
		read: async () => cred,
		clear: async () => undefined
	};
	const fetch = vi.fn(async () =>
		Response.json({
			actor: { id: cred.principalId, name: 'Owner', email: 'o@example.test', emailVerified: true }
		})
	);
	const http = new HostedHttpAdapter({
		origin,
		credentials: store.read,
		fetch: fetch as unknown as typeof globalThis.fetch
	});
	const auth = new NativeAuthService({
		origin,
		http,
		store: store as unknown as NativeSessionAdapter,
		open: vi.fn()
	});
	expect(auth.projectPreviewHost).toBeUndefined();
	await auth.status();
	expect(auth.projectPreviewHost).toBe('harness.example.invalid');
	await auth.disconnect();
	expect(auth.projectPreviewHost).toBeUndefined();
});
