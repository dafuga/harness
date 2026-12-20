import { rmSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { createTempDirectory } from '../../temporary';
import { deployedFlow, ingress } from './deployed';
import { isolatedFlow } from './fixture';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});
test.each([
	Response.redirect('https://access.example.invalid/'),
	new Response('login', { status: 401, headers: { 'Content-Type': 'text/html' } })
])('ingress rejects a login challenge', async (response) => {
	const send = vi.fn(async () => response);
	vi.stubGlobal('fetch', send);
	await expect(ingress()).rejects.toThrow('Unexpected HTTPS');
	expect(send).toHaveBeenCalledTimes(1);
	expect(send).toHaveBeenCalledWith(
		expect.any(String),
		expect.objectContaining({ redirect: 'manual' })
	);
});
test('live proof cannot fall back to a local credential or the device vault', async () => {
	vi.stubEnv('HARNESS_PROTECTED_TEST_SESSION', '');
	const send = vi.fn();
	vi.stubGlobal('fetch', send);
	await expect(deployedFlow()).rejects.toThrow('Missing isolated TEST');
	expect(send).not.toHaveBeenCalled();
});

test('a malformed enrollment cannot register a phone on the fixture listener', async () => {
	const root = await createTempDirectory('pf-deny-', '/tmp');
	try {
		const flow = await isolatedFlow(root);
		try {
			const response = await flow.post('/v1/device/bind', '{}');
			expect(response.status).toBe(403);
			expect(response.headers.has('location')).toBe(false);
		} finally {
			await flow.close();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 20000);
