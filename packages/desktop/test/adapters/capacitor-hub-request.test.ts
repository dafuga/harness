import { describe, expect, test, vi } from 'vitest';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import { CapacitorProjectsService } from '../../src/lib/verification-evidence/select-environment/CapacitorProjectsService';
import type { DesktopBridge } from '../../src/models/development-tooling/DesktopBridge.types';
import type {
	AccountNativeCall,
	AccountNativePlugin,
	AccountNativeReply
} from '../../src/models/development-tooling/Environment.types';

// The iPhone Hub transport: one validated request over this phone's signed
// account channel, the same bridge shape the Mac main process offers. The
// plugin double only stands in for the Swift side that owns the session;
// every call, refusal and account change below is the real adapter code.
const reply = (status: number, body: unknown): AccountNativeReply => ({
	status,
	contentType: 'application/json',
	data: Buffer.from(JSON.stringify(body), 'utf8').toString('base64')
});

function fakePhone(request: (call: AccountNativeCall) => Promise<AccountNativeReply>) {
	const send = vi.fn(request);
	const signedIn = () =>
		Promise.resolve({
			configured: true,
			state: 'signed-in' as const,
			actor: { id: 'actor-1', name: 'Ada', email: 'ada@example.invalid' }
		});
	const plugin: AccountNativePlugin = {
		status: vi.fn(signedIn),
		connect: vi.fn(signedIn),
		disconnect: vi.fn(async () => ({ configured: true, state: 'signed-out' as const })),
		request: send
	};
	const bridge = new CapacitorAccountAdapter({ plugin }).connect();
	return { bridge, plugin, sent: () => send.mock.calls.map(([call]) => call) };
}

describe('Capacitor hubRequest transport', () => {
	test('a GET and a POST reach the signed channel exactly as asked, answered parsed', async () => {
		const { bridge, sent } = fakePhone(async () => reply(200, { granted: true }));
		await expect(bridge.hubRequest!({ method: 'GET', path: '/api/hub-home' })).resolves.toEqual({
			granted: true
		});
		await expect(
			bridge.hubRequest!({ method: 'post', path: '/api/hub-home/chat' })
		).resolves.toEqual({
			granted: true
		});
		expect(sent()).toEqual([
			{ method: 'GET', path: '/api/hub-home' },
			{ method: 'POST', path: '/api/hub-home/chat' }
		]);
	});

	test('verbs and paths outside the channel rules are refused before any call', async () => {
		const { bridge, plugin } = fakePhone(async () => reply(200, {}));
		for (const input of [
			{ method: 'DELETE', path: '/api/hub-home' },
			{ method: 'PUT', path: '/api/hub-personal' },
			{ method: 'GET', path: '/api/hub-home?scope=work' },
			{ method: 'GET', path: '/api/../tracker-overview' },
			{ method: 'GET', path: 'https://example.invalid/api/hub-home' },
			{ method: 'GET', path: '/hub-home' },
			{ method: 'GET', path: `/api/${'a'.repeat(210)}` }
		])
			await expect(bridge.hubRequest!(input)).rejects.toThrow('Invalid Hub request.');
		expect(plugin.request).not.toHaveBeenCalled();
	});

	test('a Hub refusal keeps its status, and a lost session reads as 401', async () => {
		const refused = fakePhone(async () => reply(403, { error: 'forbidden' }));
		await expect(
			refused.bridge.hubRequest!({ method: 'GET', path: '/api/hub-home' })
		).rejects.toMatchObject({ status: 403 });
		const lost = fakePhone(async () => {
			throw Object.assign(new Error('session required'), { code: 'session-required' });
		});
		await expect(
			lost.bridge.hubRequest!({ method: 'GET', path: '/api/hub-home' })
		).rejects.toMatchObject({ status: 401 });
	});

	test('an answer asked for before an account change is discarded, never used', async () => {
		let release: (reply: AccountNativeReply) => void = () => undefined;
		const pending = new Promise<AccountNativeReply>((resolve) => {
			release = resolve;
		});
		const { bridge } = fakePhone(() => pending);
		const asked = bridge.hubRequest!({ method: 'GET', path: '/api/hub-home' });
		await bridge.disconnectHosted!();
		release(reply(200, { granted: true }));
		await expect(asked).rejects.toMatchObject({ status: 401, code: 'superseded' });
	});

	test('the phone bridge offers the cloud hubRequest, and nothing without an account', async () => {
		const { bridge } = fakePhone(async () => reply(200, { ok: true }));
		const phone = new CapacitorProjectsService({
			cloud: bridge,
			mac: {} as DesktopBridge
		}).connect();
		expect(phone.hubRequest).toBe(bridge.hubRequest);
		await expect(phone.hubRequest!({ method: 'GET', path: '/api/hub-home' })).resolves.toEqual({
			ok: true
		});
		const bare = new CapacitorProjectsService({
			cloud: {} as DesktopBridge,
			mac: {} as DesktopBridge
		}).connect();
		expect(bare.hubRequest).toBeUndefined();
	});
});
