import { Duplex } from 'node:stream';
import { expect, test } from 'vitest';
import { MythosRunnerAdapter } from '../../../src/adapters/execution-runtimes/MythosRunnerAdapter';
import type { MythosRunnerHost } from '../../../src/adapters/execution-runtimes/MythosRunnerAdapter.types';
import {
	buildNordVpnSecretsTar,
	MYTHOS_RUNNER_CONTAINER,
	MYTHOS_VPN_CONTAINER,
	mythosColimaStartArgs,
	mythosRunnerRunArgs,
	mythosVpnCreateArgs
} from '../../../src/adapters/execution-runtimes/mythos-runner-adapter/mythosRunnerArgs';

function mockHost(country: string) {
	const dockerCalls: string[][] = [];
	const tarCopies: { container: string; destination: string; size: number }[] = [];
	const execRuns: { container: string; command: string[]; stdinLine: string }[] = [];
	const host: MythosRunnerHost = {
		async docker(args: string[]) {
			dockerCalls.push(args);
			if (args[0] === 'ps') {
				return [
					`${MYTHOS_VPN_CONTAINER}\trunning\tqmcgaw/gluetun:v3`,
					`${MYTHOS_RUNNER_CONTAINER}\trunning\tharness-mythos-runner:1`
				].join('\n');
			}
			return '';
		},
		stream(args: string[]) {
			const chunks: Buffer[] = [];
			const duplex = new Duplex({
				read() {},
				write(chunk, _encoding, done) {
					chunks.push(Buffer.from(chunk));
					done();
				},
				final(done) {
					const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8').trim()) as {
						checkOnly?: boolean;
						verifyKeyOnly?: boolean;
					};
					if (args.includes(MYTHOS_RUNNER_CONTAINER) && parsed.checkOnly) {
						duplex.push(JSON.stringify({ ok: true, country }) + '\n');
					} else if (parsed.verifyKeyOnly) {
						duplex.push(JSON.stringify({ ok: true, country, status: 200 }) + '\n');
					}
					duplex.push(null);
					done();
				}
			});
			return duplex;
		},
		async execInteractive(container, command, stdinLine) {
			execRuns.push({ container, command, stdinLine });
			return { exitCode: 0 };
		},
		async copyTarToContainer(container, destination, tarBytes) {
			tarCopies.push({ container, destination, size: tarBytes.length });
		}
	};
	return { host, dockerCalls, tarCopies, execRuns };
}

test('mythosRunnerArgs keeps secrets out of container args and builds mode-0600 tar', () => {
	const creds = { openvpnUser: 'nord-secret-user', openvpnPassword: 'nord-secret-password' };
	expect(mythosColimaStartArgs()).toContain('--mount=none');
	const vpnArgs = mythosVpnCreateArgs(creds);
	expect(vpnArgs).toContain('--env=SERVER_COUNTRIES=Canada');
	expect(vpnArgs).toContain('--publish=127.0.0.1:18888:8888');
	expect(vpnArgs.join(' ')).not.toContain('nord-secret-user');
	const runnerArgs = mythosRunnerRunArgs();
	expect(runnerArgs).toContain(`--network=container:${MYTHOS_VPN_CONTAINER}`);
	const tar = buildNordVpnSecretsTar(creds);
	expect(tar.subarray(512 + 100, 512 + 108).toString('ascii')).toContain('0000600');
});

test('MythosRunnerAdapter verifies CA exit with PT host and streams API key via stdin', async () => {
	const { host, dockerCalls, tarCopies, execRuns } = mockHost('CA');
	const adapter = new MythosRunnerAdapter({
		host,
		executeColima: async () => undefined,
		fetchHostCountry: async () => 'PT'
	});
	const status = await adapter.setup({
		imageDir: '/tmp/mythos-deploy',
		nordVpn: { openvpnUser: 'u', openvpnPassword: 'p' }
	});
	expect(status.containerCountry).toBe('CA');
	expect(status.hostCountry).toBe('PT');
	expect(tarCopies[0]?.destination).toBe('/run');
	expect(dockerCalls.some((c) => c[0] === 'start')).toBe(true);
	const exitCode = await adapter.runClaude({
		apiKey: 'sk-ant-api03-testkey1234567890abcdefghijklmnop',
		model: 'claude-mythos-5-2',
		args: ['-p', 'Reply OK']
	});
	expect(exitCode).toBe(0);
	expect(JSON.parse(execRuns[0].stdinLine)).toMatchObject({ model: 'claude-mythos-5-2' });
});

test('MythosRunnerAdapter fails closed when runner exit country is not CA', async () => {
	const { host, execRuns } = mockHost('PT');
	const adapter = new MythosRunnerAdapter({
		host,
		executeColima: async () => undefined,
		fetchHostCountry: async () => 'PT'
	});
	await expect(
		adapter.runClaude({
			apiKey: 'sk-ant-api03-testkey1234567890abcdefghijklmnop',
			model: 'claude-mythos-5-2',
			args: ['-p', 'Reply OK']
		})
	).rejects.toThrow(/expected CA/);
	expect(execRuns).toHaveLength(0);
});
