import { expect, test } from 'vitest';
import type { AccountDevice } from '../../src/models/accounts-access/HubAuth.types';
import { EMAIL_PROOF_COOKIE, SESSION_COOKIE } from '../../src/utils/authCookies';
import { another, emailFixture, linActor } from '../support/emailFixture';
import { ORIGIN, ada } from '../support/authFixture';
import { errorOf, hubFixture } from '../support/hubFixture';

test('email proof characterizes wrong code, 5-attempt lock, 10-minute expiry, and 1-minute rate limit', async () => {
	const hub = await emailFixture();
	const { browser } = await hub.pending();
	const code = await hub.code(browser);

	// Rate limit: second send within 1 minute is refused with 429 email-rate-limited
	expect(await errorOf(await browser.post('/api/auth/email/start'))).toBe('429 email-rate-limited');

	// Wrong code returns 400 email-code-invalid and locks after 5 wrong attempts
	for (let attempt = 0; attempt < 5; attempt++) {
		expect(await errorOf(await hub.verify(browser, another(code)))).toBe('400 email-code-invalid');
	}
	expect(await errorOf(await hub.verify(browser, code))).toBe('400 email-code-invalid');
	expect(browser.cookies.has(SESSION_COOKIE)).toBe(false);

	// Fresh code after 1-minute cooldown succeeds, while an expired code after 10 min returns 401
	hub.advance(61_000);
	const fresh = await hub.code(browser);
	hub.advance(600_000);
	expect(await errorOf(await hub.verify(browser, fresh))).toBe('401 email-proof-required');
	const status = (await (await browser.get('/api/auth/status')).json()) as Record<string, unknown>;
	expect('emailProof' in status).toBe(false);

	// Fresh pending proof + valid code signs in and clears EMAIL_PROOF_COOKIE
	const second = await hub.pending();
	const okCode = await hub.code(second.browser);
	const verified = await hub.verify(second.browser, okCode);
	expect(verified.status).toBe(200);
	expect(verified.headers.get('cache-control')).toBe('no-store');
	expect(verified.headers.get('x-content-type-options')).toBe('nosniff');
	expect(await verified.json()).toEqual({ actor: linActor });
	expect(second.browser.setCookies.some((c) => c.startsWith(`${EMAIL_PROOF_COOKIE}=;`) && c.includes('Max-Age=0'))).toBe(true);
});

test('foreign or missing origin is refused with 403 origin-denied across all sign-in and device writes', async () => {
	const hub = await hubFixture();
	const browser = hub.browser();
	const { nonce, csrf } = await hub.challenge(browser);
	const credential = await hub.google.sign(hub.google.claims(nonce));

	for (const origin of ['https://evil.example', 'null', '']) {
		expect(await errorOf(await browser.post('/api/auth/challenge', {}, { origin }))).toBe(
			'403 origin-denied'
		);
		expect(
			await errorOf(await browser.post('/api/auth/google', { credential, csrf }, { origin }))
		).toBe('403 origin-denied');
	}

	// Original challenge was not spent by foreign-origin rejections
	expect((await browser.post('/api/auth/google', { credential, csrf })).status).toBe(200);

	// Foreign-origin logout and device removal are refused without ending the session
	expect(
		await errorOf(await browser.post('/api/auth/logout', {}, { origin: 'https://evil.example' }))
	).toBe('403 origin-denied');
	expect(
		await errorOf(
			await browser.post('/api/account/devices', { id: 'any' }, { origin: 'https://evil.example' })
		)
	).toBe('403 origin-denied');
	expect(await hub.auth.actor(browser.request('/api/projects'))).toEqual(ada);

	// Foreign-origin email start/verify are refused with 403 origin-denied
	const emailHub = await emailFixture();
	const pending = await emailHub.pending();
	expect(
		await errorOf(
			await pending.browser.post('/api/auth/email/start', {}, { origin: 'https://evil.example' })
		)
	).toBe('403 origin-denied');
	expect(
		await errorOf(
			await pending.browser.post(
				'/api/auth/email/verify',
				{ code: '12345678' },
				{ origin: 'https://evil.example' }
			)
		)
	).toBe('403 origin-denied');
});

test('signing out clears current session cookies and revoking all devices signs out everywhere', async () => {
	const hub = await hubFixture();
	const laptop = hub.browser();
	const phone = hub.browser();
	await hub.signIn(laptop);
	await hub.signIn(phone);

	const listed = await laptop.get('/api/account/devices');
	expect(listed.status).toBe(200);
	const { devices, currentDeviceId } = (await listed.json()) as {
		devices: AccountDevice[];
		currentDeviceId: string | null;
	};
	expect(devices).toHaveLength(2);
	expect(currentDeviceId).toBeTruthy();

	// Unknown valid-format id returns 404 not-found; invalid format returns 400 invalid-request
	expect(await errorOf(await laptop.post('/api/account/devices', { id: 'short' }))).toBe(
		'400 invalid-request'
	);
	expect(await errorOf(await laptop.post('/api/account/devices', { id: 'x'.repeat(32) }))).toBe(
		'404 not-found'
	);

	// Revoking other devices first, then current device last signs out all sessions everywhere
	const ordered = [
		...devices.filter((d) => d.id !== currentDeviceId),
		...devices.filter((d) => d.id === currentDeviceId)
	];
	for (const device of ordered) {
		const removed = await laptop.post('/api/account/devices', { id: device.id });
		expect(removed.status).toBe(200);
		expect(await removed.json()).toEqual({ ok: true });
	}
	expect(await hub.auth.actor(laptop.request('/api/projects'))).toBeNull();
	expect(await hub.auth.actor(phone.request('/api/projects'))).toBeNull();

	// Single-session logout clears cookies with Max-Age=0
	const third = hub.browser();
	await hub.signIn(third);
	const out = await third.post('/api/auth/logout');
	expect(out.status).toBe(200);
	expect(await out.json()).toEqual({ ok: true });
	expect(third.setCookies).toContain(
		`${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
	);
	expect(await hub.auth.actor(new Request(`${ORIGIN}/api/projects`))).toBeNull();
});
