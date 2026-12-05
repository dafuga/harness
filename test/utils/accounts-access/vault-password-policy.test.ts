import { expect, test } from 'vitest';
import {
	assertVaultMockAllowed,
	deriveVaultService,
	formatVaultHandle,
	generateStrongPassword,
	normalizeVaultAccount,
	normalizeVaultDomain,
	parseVaultHandle,
	resolveVaultSite,
	siteMatchesHost,
	vaultPasswordPolicy
} from '../../../src/utils/accounts-access/vaultPasswordPolicy';

test('normalizes domains, resolves aliases and derives broker service IDs', () => {
	expect(resolveVaultSite('x.com')).toEqual({ domain: 'x.com', service: 'x-com' });
	expect(resolveVaultSite('X')).toEqual({ domain: 'x.com', service: 'x-com' });
	expect(resolveVaultSite('npm')).toEqual({ domain: 'www.npmjs.com', service: 'npm-web' });
	expect(resolveVaultSite('App.Example.COM')).toEqual({
		domain: 'app.example.com',
		service: 'app-example-com'
	});
	expect(resolveVaultSite('x.com', 'nudge-x')).toEqual({ domain: 'x.com', service: 'nudge-x' });
	expect(deriveVaultService('signup.localhost')).toBe('signup-localhost');
	expect(() => normalizeVaultDomain('127.0.0.1')).toThrow(/Invalid Vault site domain/u);
	expect(() => normalizeVaultDomain('localhost')).toThrow(/Invalid Vault site domain/u);
	expect(() => normalizeVaultDomain('https://x.com')).toThrow(/Invalid Vault site domain/u);
});

test('formats and parses canonical vault handles and rejects malformed ones', () => {
	const handle = formatVaultHandle('X.COM', 'danielfugere28+nudge@gmail.com');
	expect(handle).toBe('vault://x.com/danielfugere28+nudge@gmail.com');
	expect(parseVaultHandle(handle)).toEqual({
		handle: 'vault://x.com/danielfugere28+nudge@gmail.com',
		domain: 'x.com',
		account: 'danielfugere28+nudge@gmail.com'
	});
	expect(() => parseVaultHandle('https://x.com/user')).toThrow(/vault:\/\//u);
	expect(() => parseVaultHandle('vault://x.com/')).toThrow(/vault:\/\/<domain>\/<account>/u);
	expect(() => normalizeVaultAccount('bad\nuser')).toThrow(/Invalid Vault account/u);
});

test('matches exact domain and subdomains without allowing lookalike suffixes', () => {
	expect(siteMatchesHost('x.com', 'x.com')).toBe(true);
	expect(siteMatchesHost('x.com', 'www.x.com')).toBe(true);
	expect(siteMatchesHost('x.com', 'mobile.x.com')).toBe(true);
	expect(siteMatchesHost('x.com', 'evilx.com')).toBe(false);
	expect(siteMatchesHost('x.com', 'evil-x.com')).toBe(false);
	expect(siteMatchesHost('x.com', 'x.com.evil.test')).toBe(false);
});

test('generates CSPRNG passwords honoring length, presets, symbols and exclusions', () => {
	const xPolicy = vaultPasswordPolicy({ site: 'x.com' });
	expect(xPolicy).toMatchObject({ length: 24, symbols: true, sitePreset: 'x.com' });
	const pwdA = generateStrongPassword(xPolicy);
	const pwdB = generateStrongPassword(xPolicy);
	try {
		const textA = pwdA.toString('utf8');
		expect(textA).toHaveLength(24);
		expect(textA).not.toBe(pwdB.toString('utf8'));
		expect(textA).toMatch(/[A-Z]/u);
		expect(textA).toMatch(/[a-z]/u);
		expect(textA).toMatch(/[0-9]/u);
		expect(textA).toMatch(/[^A-Za-z0-9]/u);
	} finally {
		pwdA.fill(0);
		pwdB.fill(0);
	}
	const noSym = generateStrongPassword(
		vaultPasswordPolicy({ site: 'example.test', length: 16, symbols: false, exclude: '0O1lI' })
	);
	try {
		expect(noSym.toString('utf8')).toMatch(/^[A-Za-z0-9]{16}$/u);
		expect(noSym.toString('utf8')).not.toMatch(/[0O1lI]/u);
	} finally {
		noSym.fill(0);
	}
	expect(() => vaultPasswordPolicy({ site: 'example.test', length: 4 })).toThrow(
		/between 8 and 128/u
	);
});

test('production guard refuses mock mode whenever production environment markers are set', () => {
	expect(() => assertVaultMockAllowed(false, { NODE_ENV: 'production' })).not.toThrow();
	expect(() => assertVaultMockAllowed(true, { NODE_ENV: 'test' })).not.toThrow();
	expect(() => assertVaultMockAllowed(true, { NODE_ENV: 'production' })).toThrow(
		/forbidden in production/u
	);
	expect(() => assertVaultMockAllowed(true, { HARNESS_ENV: 'production' })).toThrow(
		/forbidden in production/u
	);
	expect(() => assertVaultMockAllowed(true, { HARNESS_VAULT_PRODUCTION: '1' })).toThrow(
		/forbidden in production/u
	);
});
