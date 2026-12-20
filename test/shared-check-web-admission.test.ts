import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const host = vi.hoisted(() => ({ tester: true, rootless: true, fits: false }));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', () => ({
	isUiPartTesterHost: () => host.tester
}));
vi.mock('../src/commands/execution-runtimes/e2e-runner/e2eDockerEndpoint', () => ({
	resolveE2eDockerEndpoint: () => ({ engine: 'podman' }),
	localRootlessPodman: () => host.rootless
}));
vi.mock('../scripts/shared-checks/checkPrimaryDispatch', () => ({
	currentCheckPlacement: () => ({
		ranked: [
			{ node: 'dcnuc3', status: 'ok', fits: host.fits, reasons: [], score: 1, role: 'other' }
		]
	})
}));
const { admitWebSuite } = await import('../scripts/shared-checks/checkWebPlacement');
const admit = () => admitWebSuite('hub-web', 'module', 4096);

beforeEach(() => Object.assign(host, { tester: true, rootless: true, fits: false }));
afterEach(() => vi.unstubAllEnvs());

test('a browser suite that holds a resource lease is not refused for the load of its own run', async () => {
	vi.stubEnv('HARNESS_RESOURCE_LEASE', undefined);
	await expect(admit()).rejects.toThrow('available NUC capacity');
	vi.stubEnv('HARNESS_RESOURCE_LEASE', 'lease-1');
	await expect(admit()).resolves.toBeUndefined();
});

test('a lease never replaces the host and rootless container rules', async () => {
	vi.stubEnv('HARNESS_RESOURCE_LEASE', 'lease-1');
	host.rootless = false;
	await expect(admit()).rejects.toThrow('rootless Podman');
	host.tester = false;
	await expect(admit()).rejects.toThrow('eligible host');
});
