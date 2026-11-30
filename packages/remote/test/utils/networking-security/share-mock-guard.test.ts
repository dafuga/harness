import { expect, test } from 'vitest';
import { ShareMockProductionError } from '../../../src/models/networking-security/ShareMockProductionError';
import {
	isLoopbackHost,
	resolveShareMockMode,
	shareMockGuard
} from '../../../src/utils/networking-security/shareMockGuard';

const MOCK = { HARNESS_SHARE_MOCK: '1' };

test('isLoopbackHost accepts localhost, 127.0.0.1, ::1, and [::1] with optional ports or http/https', () => {
	const validHosts = [
		'localhost',
		'LOCALHOST',
		'localhost:3000',
		'http://localhost',
		'https://localhost:8443/api/share/v1',
		'127.0.0.1',
		'127.0.0.1:8787',
		'http://127.0.0.1:8787',
		'::1',
		'[::1]',
		'[::1]:8787',
		'http://[::1]:8787',
		'  localhost:5173  '
	];
	for (const host of validHosts) {
		expect(isLoopbackHost(host)).toBe(true);
	}
});

test('isLoopbackHost rejects empty, deceptive, non-loopback, userinfo, non-http, and invalid-port hosts', () => {
	const invalidHosts = [
		'',
		'   ',
		'localhost.evil.com',
		'127.0.0.1.evil.com',
		'0.0.0.0',
		'192.168.1.1',
		'127.0.0.2',
		'example.com',
		'http://localhost@evil.com',
		'http://user:pass@localhost',
		'localhost@evil.com',
		'ftp://localhost',
		'ws://localhost:8787',
		'javascript:alert(1)',
		'localhost:99999',
		'localhost:abc',
		'loc\nalhost'
	];
	for (const host of invalidHosts) {
		expect(isLoopbackHost(host)).toBe(false);
	}
});

test('shareMockGuard returns disabled mode when HARNESS_SHARE_MOCK is unset or off, even in production', () => {
	const disabled = { enabled: false, badge: null, logPrefix: '' } as const;
	for (const flag of [undefined, '', '0', 'false', 'yes']) {
		expect(shareMockGuard(flag === undefined ? {} : { HARNESS_SHARE_MOCK: flag }, {})).toEqual(
			disabled
		);
	}
	expect(
		shareMockGuard(
			{ HARNESS_SHARE_MOCK: '0', NODE_ENV: 'production' },
			{ isProductionBuild: true, host: 'hub.example.com' }
		)
	).toEqual(disabled);
});

test('shareMockGuard enables mock mode with badge and logPrefix on safe loopback or test runtime', () => {
	const expected = { enabled: true, badge: 'MOCK', logPrefix: '[MOCK]' } as const;
	const cases: [Record<string, string | undefined>, Parameters<typeof shareMockGuard>[1]][] = [
		[MOCK, { host: 'localhost:8787' }],
		[{ HARNESS_SHARE_MOCK: ' TRUE ' }, { host: '[::1]:8787' }],
		[{ ...MOCK, HARNESS_PUBLIC_ORIGIN: 'http://127.0.0.1:8787' }, { isTestRuntime: true }]
	];
	for (const [env, ctx] of cases) {
		expect(shareMockGuard(env, ctx)).toEqual(expected);
	}
});

test('shareMockGuard fails closed on production env vars (case-insensitive) even in test runtime', () => {
	const prodEnvs = [
		{ ...MOCK, NODE_ENV: 'production' },
		{ ...MOCK, NODE_ENV: '  PRODUCTION  ' },
		{ HARNESS_SHARE_MOCK: 'true', HARNESS_ENVIRONMENT: 'Production' },
		{ ...MOCK, HARNESS_HUB_ENV: ' PRODUCTION ' }
	];
	for (const env of prodEnvs) {
		expect(() => shareMockGuard(env, { host: 'localhost:8787', isTestRuntime: true })).toThrow(
			ShareMockProductionError
		);
	}
});

test('shareMockGuard fails closed on production build, non-loopback origin/host, or missing host', () => {
	const unsafeCases: [Record<string, string | undefined>, Parameters<typeof shareMockGuard>[1]][] =
		[
			[MOCK, { isProductionBuild: true, host: 'localhost', isTestRuntime: true }],
			[
				{ ...MOCK, HARNESS_PUBLIC_ORIGIN: 'https://hub.example.com' },
				{ host: 'localhost', isTestRuntime: true }
			],
			[{ ...MOCK, HARNESS_PUBLIC_ORIGIN: 'http://localhost@evil.com' }, { isTestRuntime: true }],
			[MOCK, { host: 'hub.example.com', isTestRuntime: true }],
			[MOCK, { host: 'localhost.evil.com', isTestRuntime: true }],
			[MOCK, {}],
			[MOCK, { host: '', isTestRuntime: false }],
			[MOCK, { host: null }]
		];
	for (const [env, context] of unsafeCases) {
		expect(() => shareMockGuard(env, context)).toThrow(ShareMockProductionError);
	}
});

test('ShareMockProductionError carries MOCK_IN_PRODUCTION code and resolveShareMockMode aliases shareMockGuard', () => {
	expect(resolveShareMockMode).toBe(shareMockGuard);
	try {
		resolveShareMockMode({ ...MOCK, NODE_ENV: 'production' }, { host: 'localhost' });
		expect.unreachable('Expected ShareMockProductionError');
	} catch (error) {
		expect(error).toBeInstanceOf(ShareMockProductionError);
		expect((error as ShareMockProductionError).code).toBe('MOCK_IN_PRODUCTION');
	}
});
