import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { isUiPartTesterHost } from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { withTempDir } from './support/temporary';

const os = vi.hoisted(() => ({ homedir: vi.fn(), hostname: vi.fn() }));
vi.mock('node:os', async (original) => ({ ...(await original<object>()), ...os }));
afterEach(() => vi.unstubAllEnvs());

const generic = 'Daniels-MacBook-Pro.local';
const canonical = 'harbor-mbp-2';
const valid = JSON.stringify({ node: canonical });
const nuc = JSON.stringify({ node: 'dcnuc3' });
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
	['dcnuc3', nuc, true],
	['dcnuc3.local', nuc, true],
	['dcnuc3-copy', nuc, false],
	['dcnuc3', primary, false],
	['dcnuc3', undefined, false],
	[generic, nuc, false],
	['daniel-primary-mbp', nuc, false],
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
