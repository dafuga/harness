import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { PrivateBrowserUnlockService } from '../../../src/services/execution-runtimes/PrivateBrowserUnlockService';
import type { PrivateBrowserUnlockConfig } from '../../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';
import { privateBrowserPhonePaths as paths } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { privateBrowserExecutorFixture } from '../../support/credential-vault/broker';
import { protectedProfileContainer } from '../../support/protectedProfileContainer';
import { syntheticPhone } from '../../support/protectedChromeUnlock';
import { createTempDirectory } from '../../support/temporary';

const name = 'harness-browser-fixture';

async function executor() {
	const state = await createTempDirectory('pb-unlock-', '/tmp');
	const phone = syntheticPhone();
	const browser = protectedProfileContainer(state, phone.origin, name);
	const broker = await privateBrowserExecutorFixture(state, phone.device, undefined, {
		origin: phone.origin,
		phonePort: 0,
		container: browser.container
	});
	const status = async () =>
		(await broker.agent('/status', 'GET'))[1] as { profile: { phase: string; reason?: string } };
	return {
		phone,
		browser,
		broker,
		status,
		reach: () => connect(broker.phonePort!, '127.0.0.1'),
		close: async () => {
			await broker.close();
			rmSync(state, { recursive: true, force: true });
		}
	};
}

test('a phone approval through the broker opens the encrypted profile and closing locks it', async () => {
	const { phone, browser, broker, status, reach, close } = await executor();
	const secret = 'session-cookie-fixture';
	try {
		expect(await broker.agent('/read')).toEqual([409, { error: 'Browser locked' }]);
		expect((await broker.agent('/open'))[0]).toBe(202);
		expect((await status()).profile.phase).toBe('waiting');
		expect(await broker.agent('/read')).toEqual([409, { error: 'Browser locked' }]);
		expect(existsSync(browser.home())).toBe(false);
		const approve = await phone.decision(reach);
		expect(await approve()).toEqual({ status: 'completed' });
		expect((await status()).profile).toEqual({ profile: name, phase: 'unlocked' });
		expect(await broker.agent('/read')).toEqual([200, { result: 'ordinary result' }]);
		writeFileSync(join(browser.home(), 'Cookies'), secret);
		expect(await broker.agent('/close')).toEqual([
			200,
			{ saved: true, profile: { profile: name, phase: 'locked', reason: 'saved' } }
		]);
		expect(readdirSync(browser.store)).toEqual(['profile.enc']);
		expect(readFileSync(browser.archive).includes(secret)).toBe(false);
		expect(await broker.agent('/read')).toEqual([409, { error: 'Browser locked' }]);

		expect((await broker.agent('/open'))[0]).toBe(202);
		const again = await phone.decision(reach);
		expect(await again()).toEqual({ status: 'completed' });
		expect(readFileSync(join(browser.home(), 'Cookies'), 'utf8')).toBe(secret);
	} finally {
		await close();
	}
}, 30_000);

test.each([
	['deny', 'refused', 'refused'],
	['wrong-key', 'unavailable', 'failed']
])(
	'a %s answer leaves the saved profile locked',
	async (mode, reply, reason) => {
		const { phone, browser, broker, status, reach, close } = await executor();
		try {
			await broker.agent('/open');
			await (
				await phone.decision(reach)
			)();
			await broker.agent('/close');
			const saved = readFileSync(browser.archive);
			await broker.agent('/open');
			const answer = await phone.decision(reach, mode);
			expect(await answer()).toEqual({ status: reply });
			expect((await status()).profile).toEqual({ profile: name, phase: 'locked', reason });
			// A wrong key leaves at most the empty folder the profile would have been restored into.
			expect(existsSync(browser.home()) ? readdirSync(browser.home()) : []).toEqual([]);
			expect(readFileSync(browser.archive).equals(saved)).toBe(true);
			expect(await broker.agent('/read')).toEqual([409, { error: 'Browser locked' }]);
		} finally {
			await close();
		}
	},
	30_000
);

test('a browser that crashed is reported as locked, and shutdown saves an open one', async () => {
	const { phone, browser, broker, status, reach, close } = await executor();
	try {
		await broker.agent('/open');
		await (
			await phone.decision(reach)
		)();
		await browser.crash();
		expect((await status()).profile).toEqual({ profile: name, phase: 'locked', reason: 'stopped' });
		await broker.agent('/open');
		await (
			await phone.decision(reach)
		)();
		await broker.close();
		expect(existsSync(browser.archive)).toBe(true);
		expect(await browser.container.running()).toBe(false);
	} finally {
		await close();
	}
}, 30_000);

/** The service alone, for what a well-behaved phone or container never sends. */
async function relay(overrides: Partial<PrivateBrowserUnlockConfig> = {}) {
	const state = await createTempDirectory('pb-relay-', '/tmp');
	const phone = syntheticPhone();
	const browser = protectedProfileContainer(state, phone.origin, name);
	const signed: object[] = [];
	const service = new PrivateBrowserUnlockService({
		container: browser.container,
		devices: new VaultDeviceRepository([phone.device], phone.origin),
		deviceId: phone.device.id,
		signOffer: (_device, offer) => (signed.push(offer), 'synthetic-signature'),
		...overrides
	});
	const start = (path: string) =>
		phone.proof(paths.challenge, { path, expiresAt: Date.now() + 20_000 });
	return { service, phone, browser, signed, start };
}

test('a silent phone locks the profile again when its time runs out', async () => {
	const { service, browser } = await relay({ windowMs: 300 });
	expect(await service.open()).toBe(true);
	expect(await service.open()).toBe(false);
	await expect
		.poll(async () => (await service.status()).reason, { timeout: 5_000 })
		.toBe('expired');
	expect((await service.status()).phase).toBe('locked');
	expect(await browser.container.running()).toBe(false);
}, 15_000);

test('forged and repeated requests never reach the container or end the attempt', async () => {
	const { service, browser, start, phone } = await relay();
	try {
		await service.open();
		const stale = phone.proof(paths.challenge, { path: paths.offer, expiresAt: Date.now() - 1000 });
		await expect(service.challenge(stale)).rejects.toMatchObject({ status: 401 });
		const good = start(paths.offer);
		const forged = { ...good, signature: randomBytes(64).toString('base64url') };
		await expect(service.challenge(forged)).rejects.toMatchObject({ status: 401 });
		expect(browser.connections()).toBe(0);
		await expect(service.challenge(good)).resolves.toHaveProperty('nonce');
		await expect(service.challenge(good)).rejects.toMatchObject({ status: 401 });
		expect(await service.challenge(start(paths.viewerGrant))).toBeUndefined();
		expect(await service.challenge({ ...good, deviceId: 'another-phone' })).toBeUndefined();
		expect(browser.connections()).toBe(1);
		expect((await service.status()).phase).toBe('waiting');
	} finally {
		await service.close();
	}
}, 15_000);

test('an offer for anything but this profile is never signed for the phone', async () => {
	const { service, browser, signed, phone, start } = await relay();
	// The keeper answers as the fixture profile while the executor expects another one.
	Object.defineProperty(browser.container, 'name', { value: 'harness-browser-other' });
	await service.open();
	const reply = (await service.challenge(start(paths.offer))) as { nonce: string };
	const offer = phone.proof(paths.offer, {}, reply.nonce);
	const outcome = await service.offer(offer).catch((error: { status: number }) => error.status);
	expect(signed).toHaveLength(0);
	expect(outcome).toBe(409);
	expect(await service.status()).toMatchObject({ phase: 'locked', reason: 'failed' });
}, 15_000);

test('an unenrolled phone cannot have the browser started for it', async () => {
	const { service, browser } = await relay({ deviceId: 'never-enrolled' });
	expect(await service.open()).toBe(false);
	expect(await service.status()).toMatchObject({ phase: 'locked', reason: 'failed' });
	expect(await browser.container.running()).toBe(false);
});

test('the signed app supplies separate primary and MB2 pins to the profile verifier', () => {
	const decisions = readFileSync(
		new URL(
			'../../../packages/desktop/ios/App/App/Vault/Model/VaultModel+Decisions.swift',
			import.meta.url
		),
		'utf8'
	);
	const unlock = decisions.split('func canUnlock(')[1]?.split('func unlock(')[0];
	expect(unlock).toContain(
		'connection.fixture == nil && PrivateBrowserExecutorPins.keys[connection.machine.origin] != nil'
	);
	expect(unlock).not.toContain('pb-mb2.novaylo.com');
	const plist = readFileSync(
		new URL('../../../packages/desktop/ios/App/App/Info.plist', import.meta.url),
		'utf8'
	);
	const verifier = readFileSync(
		new URL(
			'../../../packages/desktop/ios/App/App/Vault/Core/PrivateBrowserOfferSignature.swift',
			import.meta.url
		),
		'utf8'
	);
	expect(plist).toMatch(
		/<key>HarnessMB2BrowserPublicKey<\/key>\s*<string>\$\(HARNESS_MB2_BROWSER_PUBLIC_KEY\)<\/string>/u
	);
	expect(verifier).toContain('validated(Bundle.main.infoDictionary ?? [:])');
	expect(verifier).toContain('info["HarnessMB2BrowserPublicKey"]');
	expect(plist).toMatch(
		/<key>HarnessPrimaryBrowserPublicKey<\/key>\s*<string>\$\(HARNESS_PRIMARY_BROWSER_PUBLIC_KEY\)<\/string>/u
	);
	expect(verifier).toContain('info["HarnessPrimaryBrowserPublicKey"]');
	expect(verifier).toContain('pins["https://pb-mb2.novaylo.com"] = mb2');
	expect(verifier).toContain('pins["https://pb-mac.novaylo.com"] = primary');
});

test('the protected Chrome probe waits for a baseline before opening its own window', () => {
	const probe = readFileSync(
		new URL('../../../deploy/container-browser/protected-chrome-health.py', import.meta.url),
		'utf8'
	);
	expect(probe).toMatch(
		/snapshot = browser_snapshot\(Atspi, pid\)\s+if snapshot is None:\s+return 'unknown'\s+with probe_window/u
	);
});
