import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	createViewerAccess,
	viewerSessionMs
} from '../../src/utils/execution-runtimes/createViewerAccess';

const unitId = 'function.execution-runtimes-create-viewer-access';
const symbol = 'createViewerAccess';
const team = 'fixture';
const audience = 'viewer-audience';
const email = 'owner@example.test';
const issuer = `https://${team}.cloudflareaccess.com`;
const pinnedNow = Date.UTC(2027, 0, 15, 12, 0, 0);

const primary = await generateKeyPair('RS256');
const secondary = await generateKeyPair('RS256');
const key = { ...(await exportJWK(primary.publicKey)), kid: 'fixture-key' };

/** Pins only the clock so issued and expiry values are identical on every run. */
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(pinnedNow);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function mockCertificates() {
	return vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async () => Response.json({ keys: [key] }));
}

function nowSeconds() {
	return Math.floor(Date.now() / 1000);
}

/** Signs an application assertion for the fixture team; `signer` defaults to the trusted key. */
function tokenWith(
	overrides: Record<string, unknown> = {},
	signer = primary.privateKey,
	issued = nowSeconds()
) {
	const claims = {
		email,
		type: 'app',
		iss: issuer,
		aud: audience,
		iat: issued,
		exp: issued + 60,
		...overrides
	} as JWTPayload;
	return new SignJWT(claims)
		.setProtectedHeader({ alg: 'RS256', kid: key.kid })
		.setSubject('fixture-subject')
		.sign(signer);
}

test('a short token disconnects at its own expiry', async () => {
	const certificates = mockCertificates();
	const verify = createViewerAccess(team, audience, email);
	const issued = nowSeconds();
	expect(viewerSessionMs).toBe(900000);
	expect(await verify(await tokenWith({}, primary.privateKey, issued))).toBe((issued + 60) * 1000);
	expect(certificates).toHaveBeenCalledWith(
		`${issuer}/cdn-cgi/access/certs`,
		expect.objectContaining({ method: 'GET' })
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'expiry-from-token',
			evidence: 'examples-cases',
			file: 'expiry-from-token.json'
		},
		[
			{
				name: 'short token keeps its own expiry in milliseconds',
				input: { iat: issued, exp: issued + 60, viewerSessionMs },
				output: (issued + 60) * 1000
			}
		]
	);
});

test('a long token is capped at fifteen minutes from issue', async () => {
	mockCertificates();
	const verify = createViewerAccess(team, audience, email);
	const issued = nowSeconds();
	const longToken = await tokenWith({ exp: issued + 3600 }, primary.privateKey, issued);
	expect(await verify(longToken)).toBe(issued * 1000 + viewerSessionMs);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'capped-session',
			evidence: 'examples-cases',
			file: 'capped-session.json'
		},
		[
			{
				name: 'hour-long token is capped at fifteen minutes from issue',
				input: { iat: issued, exp: issued + 3600, viewerSessionMs },
				output: issued * 1000 + viewerSessionMs
			}
		]
	);
});

test('wrong email or non-application type is refused', async () => {
	mockCertificates();
	const verify = createViewerAccess(team, audience, email);
	const overrides = [{ email: 'someone-else@example.test' }, { email: undefined }, { type: 'org' }];
	for (const override of overrides) {
		expect(await verify(await tokenWith(override))).toBeUndefined();
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'wrong-identity',
			evidence: 'examples-cases',
			file: 'wrong-identity.json'
		},
		[
			{
				name: 'other owner email is refused',
				input: overrides[0],
				output: null
			},
			{
				name: 'missing email claim is refused',
				input: overrides[1],
				output: null
			},
			{
				name: 'organisation token type is refused',
				input: overrides[2],
				output: null
			}
		]
	);
});

test('wrong audience or issuer, expired or too old tokens are refused', async () => {
	mockCertificates();
	const verify = createViewerAccess(team, audience, email);
	const issued = nowSeconds();
	const overrides = [
		{ aud: 'other' },
		{ iss: 'https://another-team.cloudflareaccess.com' },
		{ exp: issued - 1 },
		{ iat: issued - 3600 }
	];
	for (const override of overrides) {
		expect(await verify(await tokenWith(override, primary.privateKey, issued))).toBeUndefined();
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'wrong-claims',
			evidence: 'examples-cases',
			file: 'wrong-claims.json'
		},
		[
			{ name: 'other audience is refused', input: overrides[0], output: null },
			{ name: 'other issuer is refused', input: overrides[1], output: null },
			{ name: 'already expired token is refused', input: overrides[2], output: null },
			{ name: 'token issued an hour ago is refused', input: overrides[3], output: null }
		]
	);
});

test('malformed or tampered tokens resolve undefined without throwing', async () => {
	mockCertificates();
	const verify = createViewerAccess(team, audience, email);
	const valid = await tokenWith();
	const [header, body, signature] = valid.split('.');
	const swapped = (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1);
	const tampered = `${header}.${body}.${swapped}`;
	const foreign = await tokenWith({}, secondary.privateKey);
	expect(await verify('not-a-jwt')).toBeUndefined();
	expect(await verify(tampered)).toBeUndefined();
	expect(await verify(foreign)).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'bad-signature',
			evidence: 'examples-cases',
			file: 'bad-signature.json'
		},
		[
			{ name: 'non-JWT string is refused', input: { assertion: 'not-a-jwt' }, output: null },
			{
				name: 'first signature character swapped is refused',
				input: { change: 'signature first character swapped' },
				output: null
			},
			{
				name: 'token signed by another key with the same kid is refused',
				input: { kid: key.kid, signer: 'second generated key pair' },
				output: null
			}
		]
	);
});
