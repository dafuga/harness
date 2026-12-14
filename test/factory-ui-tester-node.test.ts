import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { isUiPartTesterHost } from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { withTempDir } from './support/temporary';

const os = vi.hoisted(() => ({ homedir: vi.fn(), hostname: vi.fn() }));
vi.mock('node:os', async (original) => ({ ...(await original<object>()), ...os }));
afterEach(() => vi.unstubAllEnvs());

const generic = 'Generic-Laptop.local';
const worker = 'render-worker-2';
const validSpoke = JSON.stringify({ node: worker, role: 'spoke', uiRenderHost: worker });
const unconfiguredSpoke = JSON.stringify({ node: worker, role: 'spoke' });
const validRunner = JSON.stringify({ node: worker, role: 'runner', uiRenderHost: worker });
const primaryHub = JSON.stringify({ node: 'primary-dev-host', role: 'hub' });
const missingRole = JSON.stringify({ node: worker });

function profile(host: string, check: (dir: string, trackerPath: string) => void) {
	return withTempDir('ui-part-home-', (home) => {
		os.homedir.mockReturnValue(home);
		os.hostname.mockReturnValue(host);
		const dir = join(home, '.config', 'harness');
		mkdirSync(dir, { recursive: true });
		check(dir, join(dir, 'tracker.json'));
	});
}

test.each([
	[generic, validSpoke, true],
	[generic, validRunner, true],
	[generic, unconfiguredSpoke, false],
	[generic, primaryHub, false],
	[generic, missingRole, false],
	[generic, '{', false],
	[generic, undefined, false],
	['primary-dev-host', undefined, false],
	// hostname alone never qualifies without a valid spoke/runner tracker profile
	[worker, undefined, false],
	[worker + '.local', undefined, false],
	[worker, primaryHub, false],
	[worker, '{', false],
	[worker, 'null', false],
	[worker, '{}', false],
	[worker, '{"node":["render-worker-2"],"role":"spoke"}', false],
	[worker, '{"node":"remote-builder","role":"spoke"}', false],
	[worker, '{"node":"localhost","role":"spoke"}', false],
	[worker, '{"node":"render-worker-2","role":"spoke","uiRenderHost":"other-worker"}', false]
] as const)('checks the local identity for %s with profile %s', async (host, content, expected) => {
	await profile(host, (_dir, path) => {
		if (content !== undefined) writeFileSync(path, content);
		expect(isUiPartTesterHost()).toBe(expected);
	});
});

test('refuses alternate client configuration, CI and environment identity hints', async () => {
	await profile(generic, (_dir, path) => {
		const client = path + '.client';
		writeFileSync(client, validSpoke);
		vi.stubEnv('HARNESS_TRACKER_CONFIG', client);
		vi.stubEnv('HARNESS_UI_REMOTE_HOST', 'primary-dev-host');
		vi.stubEnv('GITHUB_ACTIONS', 'true');
		vi.stubEnv('TRACKER_NODE', worker);
		expect(isUiPartTesterHost()).toBe(false);
	});
});

test('an invalid local profile path cannot enable hostname fallback', async () => {
	await profile(worker, (_dir, path) => {
		writeFileSync(path + '.client', validSpoke);
		symlinkSync(path + '.client', path);
		expect(isUiPartTesterHost()).toBe(false);
	});
});
