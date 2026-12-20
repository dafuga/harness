import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	isAllowedProxyTarget,
	isDigestPinnedImage,
	isPinnedImageReference,
	loadE2eConfigFile,
	parseE2eConfig,
	validateE2eConfig,
	validateTargetUrl
} from '../src/index';

const SAMPLE_DIGEST = 'a'.repeat(64);

function makeValidConfig() {
	return {
		version: 1 as const,
		image: `ghcr.io/dafuga/harness-tester:1.0.0@sha256:${SAMPLE_DIGEST}`,
		browsers: ['chromium', 'webkit'] as const,
		targets: {
			allowed: {
				local: 'http://127.0.0.1:3323',
				dev: 'https://dev.example.pages.dev',
				staging: 'https://staging.example.pages.dev'
			}
		},
		server: {
			command: ['bun', 'scripts/start-prebuilt-worker.ts'],
			readyUrl: 'http://127.0.0.1:3323/health'
		},
		budgets: {
			file: 'docs/perf/network-budgets.json'
		},
		suites: {
			'web-offline': {
				runtime: 'container' as const,
				command: ['bunx', 'playwright', 'test'],
				profile: 'bad-lte' as const,
				target: 'local' as const,
				budgetGate: true
			},
			'ios-offline': {
				runtime: 'macos-vm' as const,
				fallbackRuntime: 'macos-host' as const,
				command: ['bun', 'scripts/native-offline-harness.ts', 'suite'],
				profile: 'bad-lte' as const
			}
		},
		credentials: {
			envFromVault: ['HARNESS_E2E_EMAIL', 'HARNESS_E2E_PASSWORD']
		}
	};
}

test('accepts a valid harness.tester.json and applies defaults', () => {
	const config = parseE2eConfig(makeValidConfig());
	expect(config.resources).toEqual({
		cpus: 2,
		memoryMiB: 4096,
		shmMiB: 1024,
		timeoutMs: 900000
	});
	expect(config.gate).toEqual({
		defaultProfile: 'good-lte',
		defaultSeed: 1,
		faultOrigin: true
	});
	expect(config.budgets).toEqual({
		file: 'docs/perf/network-budgets.json',
		prMode: 'warn',
		releaseMode: 'fail'
	});
	expect(config.server?.readyTimeoutMs).toBe(60000);
});

test('enforces pinned image references and rejects :latest', () => {
	expect(isDigestPinnedImage(`ghcr.io/dafuga/harness-tester:1.0.0@sha256:${SAMPLE_DIGEST}`)).toBe(
		true
	);
	expect(isPinnedImageReference('ghcr.io/dafuga/harness-tester:1.2.3')).toBe(true);
	expect(isPinnedImageReference('ghcr.io/dafuga/harness-tester:latest')).toBe(false);
	expect(isPinnedImageReference('ghcr.io/dafuga/harness-tester')).toBe(false);
	const bad = { ...makeValidConfig(), image: 'ghcr.io/dafuga/harness-tester:latest' };
	expect(validateE2eConfig(bad).ok).toBe(false);
});

test('rejects preprod/production target keys, prod URLs, and private/metadata IPs', () => {
	const withProdKey = {
		...makeValidConfig(),
		targets: {
			allowed: {
				local: 'http://127.0.0.1:3323',
				production: 'https://app.example.com'
			}
		}
	};
	expect(validateE2eConfig(withProdKey).ok).toBe(false);
	expect(validateTargetUrl('staging', 'https://preprod.example.com').ok).toBe(false);
	expect(validateTargetUrl('dev', 'https://prod.example.com').ok).toBe(false);
	expect(validateTargetUrl('dev', 'http://169.254.169.254/latest/meta-data').ok).toBe(false);
	expect(validateTargetUrl('dev', 'http://192.168.1.10:3000').ok).toBe(false);
	expect(validateTargetUrl('dev', 'http://10.0.0.5:8080').ok).toBe(false);
	expect(validateTargetUrl('dev', 'https://user:pass@dev.example.com').ok).toBe(false);
	expect(validateTargetUrl('local', 'https://dev.example.com').ok).toBe(false);
	expect(validateTargetUrl('local', 'http://127.0.0.1:4173').ok).toBe(true);
	expect(validateTargetUrl('staging', 'https://staging.example.pages.dev').ok).toBe(true);
});

test('checks proxy destinations against the allowlist', () => {
	const allowed = [{ protocol: 'https:' as const, hostname: 'dev.example.pages.dev', port: 443 }];
	expect(isAllowedProxyTarget('127.0.0.1', 3323, allowed)).toBe(true);
	expect(isAllowedProxyTarget('localhost', 5173, allowed)).toBe(true);
	expect(isAllowedProxyTarget('dev.example.pages.dev', 443, allowed)).toBe(true);
	expect(isAllowedProxyTarget('dev.example.pages.dev', 8443, allowed)).toBe(false);
	expect(isAllowedProxyTarget('prod.example.pages.dev', 443, allowed)).toBe(false);
	expect(isAllowedProxyTarget('169.254.169.254', 80, allowed)).toBe(false);
	expect(isAllowedProxyTarget('10.0.0.1', 443, allowed)).toBe(false);
});

test('rejects invalid suite and credential configurations', () => {
	const badFallback = {
		...makeValidConfig(),
		suites: {
			web: {
				runtime: 'container' as const,
				fallbackRuntime: 'macos-host' as const,
				command: ['bunx', 'playwright', 'test']
			}
		}
	};
	expect(validateE2eConfig(badFallback).ok).toBe(false);
	const badCred = {
		...makeValidConfig(),
		credentials: { envFromVault: ['HARNESS_E2E_PASSWORD=secret'] }
	};
	expect(validateE2eConfig(badCred).ok).toBe(false);
	const badReadyUrl = {
		...makeValidConfig(),
		server: { command: ['bun', 'run', 'dev'], readyUrl: 'https://dev.example.com/health' }
	};
	expect(validateE2eConfig(badReadyUrl).ok).toBe(false);
});

test('loads and validates harness.tester.json from disk', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-config-'));
	try {
		const filePath = join(dir, 'harness.tester.json');
		await writeFile(filePath, JSON.stringify(makeValidConfig(), null, 2));
		const loaded = await loadE2eConfigFile(filePath);
		expect(loaded.version).toBe(1);
		expect(Object.keys(loaded.suites)).toEqual(['web-offline', 'ios-offline']);

		await writeFile(filePath, '{not json');
		await expect(loadE2eConfigFile(filePath)).rejects.toThrow('Failed to parse JSON');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
