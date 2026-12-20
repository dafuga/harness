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
