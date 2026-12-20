import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { isUiPartTesterHost } from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { withTempDir } from './support/temporary';

const os = vi.hoisted(() => ({
	homedir: vi.fn(),
	hostname: vi.fn(),
	platform: vi.fn(),
	arch: vi.fn(),
	userInfo: vi.fn()
}));
vi.mock('node:os', async (original) => ({ ...(await original<object>()), ...os }));
afterEach(() => vi.unstubAllEnvs());

const generic = 'Daniels-MacBook-Pro.local';
const canonical = 'harbor-mbp-2';
const valid = JSON.stringify({ node: canonical });
const primary = JSON.stringify({ node: 'daniel-primary-mbp' });

function profile(host: string, check: (path: string) => void) {
	return withTempDir('ui-part-home-', (home) => {
		os.homedir.mockReturnValue(home);
		os.hostname.mockReturnValue(host);
		const dir = join(home, '.config', 'harness');
		mkdirSync(dir, { recursive: true });
		check(join(dir, 'tracker.json'));
	});
}

test.each([
	[generic, valid, true],
	[generic, primary, false],
	[generic, '{', false],
	[generic, undefined, false],
	['daniel-primary-mbp', undefined, false],
	[canonical, undefined, true],
	[canonical + '.local', undefined, true],
	[canonical + '-copy.local', undefined, false],
	[canonical, primary, false],
	[canonical, '{', false],
	[canonical, 'null', false],
	[canonical, '{}', false],
	[canonical, '{"node":["harbor-mbp-2"]}', false],
	[canonical, '{"node":"harbor-mbp-2.local"}', false]
] as const)('checks the local identity for %s with profile %s', async (host, content, expected) => {
	await profile(host, (path) => {
		if (content !== undefined) writeFileSync(path, content);
		expect(isUiPartTesterHost()).toBe(expected);
	});
});

test('refuses alternate client configuration, CI and environment identity hints', async () => {
	await profile(generic, (path) => {
		const client = path + '.client';
		writeFileSync(client, valid);
		vi.stubEnv('HARNESS_TRACKER_CONFIG', client);
		vi.stubEnv('GITHUB_ACTIONS', 'true');
		vi.stubEnv('TRACKER_NODE', canonical);
		expect(isUiPartTesterHost()).toBe(false);
	});
});

test('an invalid local profile path cannot enable hostname fallback', async () => {
	await profile(canonical, (path) => {
		writeFileSync(path + '.client', valid);
		symlinkSync(path + '.client', path);
		expect(isUiPartTesterHost()).toBe(false);
	});
});

test.each([
	['dcnuc3', 'linux', 'x64', 'harness', 'dcnuc3', true],
	['dcnuc3.local', 'linux', 'x64', 'harness', 'dcnuc3', true],
	['dcnuc3-copy', 'linux', 'x64', 'harness', 'dcnuc3', false],
	['daniel-primary-mbp', 'linux', 'x64', 'harness', 'dcnuc3', false],
	['dcnuc3', 'darwin', 'x64', 'harness', 'dcnuc3', false],
	['dcnuc3', 'linux', 'arm64', 'harness', 'dcnuc3', false],
	['dcnuc3', 'linux', 'x64', 'root', 'dcnuc3', false],
	['dcnuc3', 'linux', 'x64', 'harness', undefined, false],
	['dcnuc3', 'linux', 'x64', 'harness', 'daniel-primary-mbp', false]
] as const)('checks NUC web worker identity %#', async (...identity) => {
	const [host, platform, arch, username, node, expected] = identity;
	vi.stubEnv('GITHUB_ACTIONS', 'false');
	await profile(host, (path) => {
		os.platform.mockReturnValue(platform);
		os.arch.mockReturnValue(arch);
		os.userInfo.mockReturnValue({ username, homedir: os.homedir() });
		if (node) writeFileSync(path, JSON.stringify({ node }));
		expect(isUiPartTesterHost()).toBe(expected);
		vi.stubEnv('GITHUB_ACTIONS', 'true');
		expect(isUiPartTesterHost()).toBe(false);
		vi.stubEnv('GITHUB_ACTIONS', 'false');
		os.userInfo.mockReturnValue({ username, homedir: '/wrong-home' });
		expect(isUiPartTesterHost()).toBe(false);
	});
});

test('admits a primary Mac web fallback only with the matching account and live placement', async () => {
	vi.stubEnv('GITHUB_ACTIONS', 'false');
	await profile(generic, (path) => {
		os.platform.mockReturnValue('darwin');
		os.arch.mockReturnValue('arm64');
		os.userInfo.mockReturnValue({ username: 'danielfugere', homedir: os.homedir() });
		writeFileSync(path, primary);
		expect(isUiPartTesterHost()).toBe(false);
		expect(isUiPartTesterHost(() => false)).toBe(false);
		vi.stubEnv('HARNESS_CHECK_ALLOW_LOCAL_E2E', undefined);
		expect(isUiPartTesterHost(() => true)).toBe(false);
		vi.stubEnv('HARNESS_CHECK_ALLOW_LOCAL_E2E', '1');
		expect(isUiPartTesterHost(() => true)).toBe(true);
		vi.stubEnv('HARNESS_CHECK_ALLOW_LOCAL_E2E', '0');
		expect(isUiPartTesterHost(() => true)).toBe(false);
		vi.stubEnv('HARNESS_CHECK_ALLOW_LOCAL_E2E', '1');
		os.userInfo.mockReturnValue({ username: 'danielfugere', homedir: '/wrong-home' });
		expect(isUiPartTesterHost(() => true)).toBe(false);
	});
});

test('web placement uses the primary only when the NUC is full and MB2 unavailable', async () => {
	const { selectWebHost } = await import('../scripts/shared-checks/checkWebPlacement');
	const row = (node: string, fits = true, status: 'ok' | 'offline' | 'busy' = 'ok') => ({
		node,
		role: 'other' as const,
		status,
		fits,
		score: 1,
		reasons: []
	});
	const primary = row('daniel-primary-mbp'),
		nuc = row('dcnuc3'),
		mac = row('harbor-mbp-2');
	const pick = (...ranked: ReturnType<typeof row>[]) =>
		selectWebHost(
			'packages/hub',
			{ kind: 'build', needs_ram_gb: 2, needs_cores: 2, recommended: null, ranked },
			'container',
			'page',
			{ rootless: true, primaryApproved: true }
		);
	expect(pick(primary, mac, nuc)).toBe(nuc.node);
	expect(pick({ ...nuc, fits: false }, primary, mac)).toBe(mac.node);
	expect(pick(primary, row(mac.node, false, 'offline'), row(nuc.node, false, 'busy'))).toBe(
		primary.node
	);
	expect(
		pick({ ...primary, fits: false }, row(mac.node, false, 'offline'), { ...nuc, fits: false })
	).toBeUndefined();
	expect(pick(primary)).toBeUndefined();
	expect(pick(primary, nuc, nuc, mac)).toBeUndefined();
});

test('generated TestFactory checks the admission rows and preserves contract affinity', async () => {
	const { executeSelectTestHost } =
		await import('../output/built-factories/TestFactory/steps/select-test-host/select-test-host');
	const { default: samples } =
		await import('../output/built-factories/TestFactory/steps/select-test-host/samples.json');
	const choose = (placementRequest: unknown) =>
		executeSelectTestHost({ placementRequest }).placementDecision;
	const sample = samples['select-test-host:call'].placementRequest;
	const [nuc, mb2, mac] = sample.candidates;
	expect(choose(samples['select-test-host:primary-permission'].placementRequest).host).toBeNull();
	expect(choose(samples['select-test-host:rootless'].placementRequest).host).toBe('harbor-mbp-2');
	for (const kind of ['module', 'page', 'factory', 'component']) {
		const request = { ...sample, kind, candidates: [mac, mb2, nuc] };
		expect(choose(request).host).toBe(nuc.node);
		expect(choose({ ...request, runtime: 'contract' }).host).toBe(mac.node);
		expect(choose({ ...request, runtime: 'macos-vm' }).host).toBe(mb2.node);
		expect(
			choose({
				...request,
				runtime: 'web-review',
				candidates: [
					{ ...mac, primaryApproved: true },
					{ ...nuc, freeSlots: 0 },
					{ ...mb2, status: 'offline' }
				]
			})
		).toMatchObject({ host: mac.node, usedFallback: true });
	}
	expect(() => choose({ ...sample, candidates: [nuc, nuc] })).toThrow();
	expect(() => choose({ ...sample, candidates: [{ ...nuc, freeSlots: -1 }] })).toThrow();
});
