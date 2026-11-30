import { describe, expect, test } from 'vitest';
import {
	PersonalMockProductionError,
	resolvePersonalMockMode
} from '../../../src/utils/projects-sessions/personalMockGuard';

describe('resolvePersonalMockMode', () => {
	test('stays disabled with no badge or log prefix when the switch is unset or 0', () => {
		const off = { enabled: false, badge: null, logPrefix: '' };
		expect(resolvePersonalMockMode({})).toEqual(off);
		expect(resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '0' })).toEqual(off);
		expect(resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: 'true' })).toEqual(off);
	});

	test('enables MOCK badge and log prefix outside production', () => {
		const state = resolvePersonalMockMode(
			{ HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'test' },
			{ isProductionBuild: false, host: '127.0.0.1' }
		);
		expect(state.enabled).toBe(true);
		expect(state.badge).toBe('MOCK');
		expect(state.logPrefix.startsWith('[MOCK]')).toBe(true);
	});

	test('accepts localhost, IPv6 loopback and no host at all', () => {
		expect(
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1' }, { host: 'localhost' }).enabled
		).toBe(true);
		expect(resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1' }, { host: '[::1]' }).enabled).toBe(
			true
		);
		expect(resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1' }).enabled).toBe(true);
	});

	test('throws PersonalMockProductionError when NODE_ENV is production', () => {
		expect(() =>
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' })
		).toThrow(PersonalMockProductionError);
	});

	test('throws PersonalMockProductionError when HARNESS_HUB_ENV or HARNESS_ENVIRONMENT is production', () => {
		expect(() =>
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1', HARNESS_HUB_ENV: 'production' })
		).toThrow(PersonalMockProductionError);
		expect(() =>
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1', HARNESS_ENVIRONMENT: 'production' })
		).toThrow(PersonalMockProductionError);
	});

	test('throws PersonalMockProductionError on a production build', () => {
		expect(() =>
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1' }, { isProductionBuild: true })
		).toThrow(PersonalMockProductionError);
	});

	test('refuses a non-loopback host even outside production', () => {
		expect(() =>
			resolvePersonalMockMode({ HARNESS_PERSONAL_MOCK: '1' }, { host: 'hub.example.com' })
		).toThrow(PersonalMockProductionError);
	});

	test('does not refuse production env when the switch is off', () => {
		expect(
			resolvePersonalMockMode({ NODE_ENV: 'production', HARNESS_HUB_ENV: 'production' }).enabled
		).toBe(false);
	});
});
