import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';
import {
	colimaStartArgs,
	ensureColima
} from '../src/adapters/execution-runtimes/container-browser-adapter/colimaRuntime';
import {
	browserEndpoint,
	dockerHost
} from '../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';
import {
	ensureIsolatedDockerConfig,
	resolveE2eDockerEndpoint
} from '../src/commands/execution-runtimes/e2e-runner/e2eDockerEndpoint';

test('the dedicated VM is small, mounts nothing and leaves the active context alone', async () => {
	expect(colimaStartArgs('/image.qcow2')).toEqual(
		expect.arrayContaining(['--cpus=2', '--memory=4', '--mount=none', '--activate=false'])
	);
	const calls: string[][] = [];
	await ensureColima({ execute: async (args) => void calls.push(args) });
	expect(calls).toEqual([['status', 'harness-browser']]);
	await expect(
		ensureColima({ execute: async () => Promise.reject(new Error('down')) })
	).rejects.toThrow('colima start harness-browser');
});

test('docker runs against the dedicated socket with a config holding no credentials', async () => {
	const endpoint = browserEndpoint('/home/someone');
	expect(endpoint.socket).toBe('/home/someone/.colima/harness-browser/docker.sock');
	await withTempDir('docker-config-', async (directory) => {
		const config = join(directory, 'docker');
		const host = dockerHost({ socket: join(directory, 'absent.sock'), config });
		await expect(host.docker(['version'])).rejects.toThrow('docker version failed');
		const written = await readFile(join(config, 'config.json'), 'utf8');
		expect(written).toContain('cliPluginsExtraDirs');
		expect(written).not.toMatch(/credsStore|auths/u);
	});
});

test('resolveE2eDockerEndpoint selects Colima on darwin and native Docker on linux', () =>
	withTempDir('harness-e2e-dockercfg-', async (dir) => {
		const mac = resolveE2eDockerEndpoint('darwin', dir, {});
		expect(mac.engine).toBe('colima');
		expect(mac.socket).toContain('.colima');

		const linux = resolveE2eDockerEndpoint('linux', dir, {}, 'generic');
		expect(linux.engine).toBe('docker');
		expect(linux.socket).toBe('/var/run/docker.sock');

		ensureIsolatedDockerConfig(linux.configDir, dir);
		const cfg = JSON.parse(await readFile(join(linux.configDir, 'config.json'), 'utf8')) as {
			cliPluginsExtraDirs: string[];
		};
		expect(cfg.cliPluginsExtraDirs).toEqual([join(dir, '.docker', 'cli-plugins')]);
	}));
