import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { test, vi, type MockInstance } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	createViewerAccess,
	viewerSessionMs
} from '../../src/utils/execution-runtimes/createViewerAccess';

const team = 'fixture';
const audience = 'viewer-audience';
const email = 'owner@example.test';
const issuer = `https://${team}.cloudflareaccess.com`;
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-create-viewer-access',
			symbol: 'createViewerAccess',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

type Fixture = {
	verify: (assertion: string) => Promise<number | undefined>;
	token: (overrides?: Record<string, unknown>, key?: CryptoKey) => Promise<string>;
	fetch: MockInstance<typeof fetch>;
	issued: number;
	expire: number;
};

async function withFixture(run: (fixture: Fixture) => Promise<void>) {
	const { privateKey, publicKey } = await generateKeyPair('RS256');
	const key = { ...(await exportJWK(publicKey)), kid: 'fixture-key' };
	const fetch = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async () => Response.json({ keys: [key] }));
	try {
		const issued = Math.floor(Date.now() / 1000);
		const expire = issued + 60;
		const token = (overrides = {}, signer: CryptoKey = privateKey) =>
			new SignJWT({
				email,
				type: 'app',
				iss: issuer,
				aud: audience,
				iat: issued,
				exp: expire,
				...overrides
			})
				.setProtectedHeader({ alg: 'RS256', kid: key.kid })
				.setSubject('fixture-subject')
				.sign(signer);
		const verify = createViewerAccess(team, audience, email);
		await run({ verify, token, fetch, issued, expire });
	} finally {
		fetch.mockRestore();
	}
}

test('a short token disconnects at its own expiry', async () => {
	await withFixture(async ({ verify, token, fetch, issued, expire }) => {
		const shortToken = await token();
		expect(viewerSessionMs).toBe(900000);
		expect(await verify(shortToken)).toBe(expire * 1000);
		expect(fetch).toHaveBeenCalledWith(
			`${issuer}/cdn-cgi/access/certs`,
			expect.objectContaining({ method: 'GET' })
		);
		record('expiry-from-token', [
			{
				name: 'short token resolves to its expiry',
				input: shortToken,
				output: (issued + 60) * 1000
			}
		]);
	});
});

test('a long token is capped at fifteen minutes from issue', async () => {
	await withFixture(async ({ verify, token, issued }) => {
		const longToken = await token({ exp: issued + 3600 });
		expect(await verify(longToken)).toBe(issued * 1000 + viewerSessionMs);
		record('capped-session', [
			{
				name: 'long token capped at issue plus 15 minutes',
				input: longToken,
				output: issued * 1000 + viewerSessionMs
			}
		]);
	});
});

test('wrong email or non-application type is refused', async () => {
	await withFixture(async ({ verify, token }) => {
		const overrides = [
			{ email: 'someone-else@example.test' },
			{ email: undefined },
			{ type: 'org' }
		];
		const cases = [];
		for (const override of overrides) {
			const input = await token(override);
			expect(await verify(input)).toBeUndefined();
			cases.push({ name: `refused: ${JSON.stringify(override)}`, input, output: undefined });
		}
		record('wrong-identity', cases);
	});
});

test('wrong audience or issuer, expired or too old tokens are refused', async () => {
	await withFixture(async ({ verify, token, issued }) => {
		const overrides = [
			{ aud: 'other' },
			{ iss: 'https://another-team.cloudflareaccess.com' },
			{ exp: issued - 1 },
			{ iat: issued - 3600 }
		];
		const cases = [];
		for (const override of overrides) {
			const input = await token(override);
			expect(await verify(input)).toBeUndefined();
			cases.push({ name: `refused: ${JSON.stringify(override)}`, input, output: undefined });
		}
		record('wrong-claims', cases);
	});
});

test('malformed or tampered tokens resolve undefined, never throw', async () => {
	await withFixture(async ({ verify, token }) => {
		const { privateKey: otherKey } = await generateKeyPair('RS256');
		const valid = await token();
		const [header, body, signature] = valid.split('.');
		const changedSignature = (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1);
		const tampered = `${header}.${body}.${changedSignature}`;
		const foreign = await token({}, otherKey);
		expect(await verify('not-a-jwt')).toBeUndefined();
		expect(await verify(tampered)).toBeUndefined();
		expect(await verify(foreign)).toBeUndefined();
		record('bad-signature', [
			{ name: 'not a jwt is refused', input: 'not-a-jwt', output: undefined },
			{ name: 'tampered signature is refused', input: tampered, output: undefined },
			{ name: 'foreign key with same kid is refused', input: foreign, output: undefined }
		]);
	});
});
