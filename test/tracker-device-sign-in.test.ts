import { expect, test } from 'vitest';
import {
	currentDeviceSignIn,
	deviceSignInPrompt,
	isDeviceSignInPage
} from '../src/utils/projects-sessions/trackerDeviceSignIn';
import { trackerDeviceSignInRegistry } from '../src/services/projects-sessions/tracker-native-runtime-service/trackerDeviceSignInRegistry';
import { trackerFleetMachineStore } from '../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { recordFleetTelemetry } from '../src/services/projects-sessions/tracker-hub-sync/hubRoutes';
import type { DeviceSignInRecord } from '../src/utils/projects-sessions/trackerDeviceSignIn.types';
import type { TrackerHubOptions } from '../src/services/projects-sessions/TrackerHubSyncService.types';

const started = Date.parse('2026-11-29T16:00:00Z');
const expiresAt = new Date(started + 60_000).toISOString();
const prompt = { provider: 'codex', code: 'MOCK-1234', expiresAt } as const;

test('keeps only the current attempt, removes the prompt on confirmation and retires its status', () => {
	let now = started;
	const registry = trackerDeviceSignInRegistry(() => now);
	const replaced = registry.register(prompt)!;
	const current = registry.register(prompt)!;
	expect(registry.approve('codex', replaced)).toBe(false);
	expect(registry.approve('google', current)).toBe(false);
	expect(registry.list()).toEqual([{ ...prompt, id: current, state: 'waiting' }]);
	expect(registry.approve('codex', current)).toBe(true);
	expect(registry.list()).toEqual([
		{
			id: current,
			expiresAt,
			provider: 'codex',
			state: 'approved',
			settledAt: new Date(now).toISOString()
		}
	]);
	now += 5 * 60_000;
	expect(registry.list()).toEqual([]);
});

test('expiry strips code from registry, stale copies, and attempted CLI completion', () => {
	let now = started;
	const registry = trackerDeviceSignInRegistry(() => now);
	const id = registry.register(prompt)!;
	const [stale] = registry.list();
	now = Date.parse(expiresAt);
	expect(registry.approve('codex', id)).toBe(false);
	const expired = { id, expiresAt, provider: 'codex', state: 'expired', settledAt: expiresAt };
	expect(registry.list()).toEqual([expired]);
	expect(currentDeviceSignIn(stale, now)).toEqual(expired);
	expect(registry.register(prompt)).toBeNull();
});

test('admits the provider approval request and rejects credentials, redirects and foreign pages', () => {
	const page = new URL('https://claude.com/cai/oauth/authorize');
	page.search = new URLSearchParams({
		code: 'true',
		client_id: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
		response_type: 'code',
		redirect_uri: 'https://platform.claude.com/oauth/code/callback',
		scope: 'user:profile user:inference',
		code_challenge_method: 'S256',
		code_challenge: 'a'.repeat(43),
		state: 'b'.repeat(43)
	}).toString();
	expect(
		deviceSignInPrompt.safeParse({ provider: 'claude', approvalUrl: page.href, expiresAt }).success
	).toBe(true);
	expect(isDeviceSignInPage(page.href)).toBe(true);
	expect(isDeviceSignInPage('https://auth.openai.com/codex/device')).toBe(true);
	expect(
		isDeviceSignInPage('https://auth.openai.com/codex/device?redirect_uri=https://example.invalid')
	).toBe(false);
	expect(deviceSignInPrompt.safeParse({ ...prompt, device_auth_id: 'fake' }).success).toBe(false);
	expect(
		deviceSignInPrompt.safeParse({ ...prompt, code: 'sk-fake-long-lived-token' }).success
	).toBe(false);
	page.searchParams.set('redirect_uri', 'https://example.invalid/callback');
	expect(isDeviceSignInPage(page.href)).toBe(false);
});

test('fleet prompts go to owner Macs and cannot be written under another computer', async () => {
	let now = started;
	const registry = trackerDeviceSignInRegistry(() => now);
	registry.register(prompt);
	const options = { now: () => now, machines: trackerFleetMachineStore() } as TrackerHubOptions;
	const exchange = (peer: string, node: string, device_sign_ins: DeviceSignInRecord[] = []) =>
		recordFleetTelemetry(
			options,
			JSON.stringify({
				sample: {
					device_login_node: node,
					device_sign_ins,
					at: new Date(now).toISOString(),
					runner: {}
				}
			}),
			peer
		);
	const published = exchange('dcnuc3', 'dcnuc3', registry.list());
	expect(published.headers.get('cache-control')).toBe('private, no-store');
	expect(await published.text()).not.toContain(prompt.code);
	expect(await exchange('dcnuc3', 'harbor-mbp-2', registry.list()).text()).not.toContain(
		prompt.code
	);
	exchange('dcnuc3', 'dcnuc3', registry.list());
	const read = await exchange('harbor-mbp-2', 'harbor-mbp-2').json();
	expect(read.machines).toContainEqual(
		expect.objectContaining({
			node: 'dcnuc3',
			device_sign_ins: [expect.objectContaining({ code: prompt.code })]
		})
	);
	now = Date.parse(expiresAt);
	const ended = await exchange('harbor-mbp-2', 'harbor-mbp-2').text();
	expect(ended).toContain('expired');
	expect(ended).not.toContain(prompt.code);
});

test('admits the official item-scoped npm login continuation only', () => {
	const approvalUrl =
		'https://www.npmjs.com/login?next=/login/cli/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
	const request = { provider: 'npm', expiresAt, itemId: 'mockitem01', approvalUrl };
	expect(deviceSignInPrompt.safeParse(request).success).toBe(true);
	expect(isDeviceSignInPage(approvalUrl)).toBe(true);
	expect(isDeviceSignInPage('not a url')).toBe(false);
	expect(deviceSignInPrompt.safeParse({ ...request, itemId: undefined }).success).toBe(false);
	expect(isDeviceSignInPage(approvalUrl + '&redirect_uri=https://example.invalid')).toBe(false);
	expect(isDeviceSignInPage(approvalUrl.replace('www.npmjs.com', 'evil.example'))).toBe(false);
	expect(isDeviceSignInPage(approvalUrl.replace('/login/cli/', '/auth/cli/'))).toBe(false);
});
