import { Duplex } from 'node:stream';
import { Command } from 'commander';
import { expect, test } from 'vitest';
import { MythosRunnerAdapter } from '../../../src/adapters/execution-runtimes/MythosRunnerAdapter';
import type { MythosRunnerHost } from '../../../src/adapters/execution-runtimes/MythosRunnerAdapter.types';
import { MythosSecretStoreAdapter } from '../../../src/adapters/execution-runtimes/MythosSecretStoreAdapter';
import { MythosCommand } from '../../../src/commands/execution-runtimes/MythosCommand';
import { runMythos } from '../../../src/workflows/execution-runtimes/runMythos';
import {
	mythosPlistPath,
	renderMythosRotatePlist
} from '../../../src/workflows/execution-runtimes/run-mythos/mythosSchedule';
import { withTempDir } from '../../support/temporary';

const TEST_KEY = 'sk-ant-api03-commandtest1234567890abcdefghij';

function createWorkflowRunner() {
	const execRuns: { stdinLine: string }[] = [];
	const host: MythosRunnerHost = {
		async docker() {
			return 'harness-mythos-vpn\trunning\tqmcgaw/gluetun:v3\nharness-mythos-runner\trunning\tharness-mythos-runner:1';
		},
		stream() {
			const duplex = new Duplex({
				read() {},
				write(_chunk, _encoding, done) {
					done();
				},
				final(done) {
					duplex.push(JSON.stringify({ ok: true, country: 'CA' }) + '\n');
					duplex.push(null);
					done();
				}
			});
			return duplex;
		},
		async execInteractive(_container, _command, stdinLine) {
			execRuns.push({ stdinLine });
			return { exitCode: 0 };
		},
		async copyTarToContainer() {}
	};
	const runner = new MythosRunnerAdapter({
		host,
		executeColima: async () => undefined,
		fetchHostCountry: async () => 'PT'
	});
	return { runner, execRuns };
}

test('MythosCommand registers mythos command and subcommands', () => {
	const program = new Command();
	new MythosCommand().register(program);
	const mythos = program.commands.find((cmd) => cmd.name() === 'mythos');
	expect(mythos).toBeDefined();
	const names = mythos!.commands.map((cmd) => cmd.name());
	expect(names).toEqual(
		expect.arrayContaining([
			'run',
			'setup',
			'status',
			'down',
			'rotate',
			'schedule',
			'store-key',
			'store-nordvpn'
		])
	);
});

test('runMythos stores credentials from stdin and launches claude-mythos-5-2 in CA runner', async () => {
	await withTempDir('mythos-wf-', async (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		const { runner, execRuns } = createWorkflowRunner();
		await runMythos({
			action: 'store-nordvpn',
			args: [],
			store,
			runner,
			readStdin: async () => JSON.stringify({ openvpnUser: 'u', openvpnPassword: 'p' })
		});
		await runMythos({
			action: 'store-key',
			args: [],
			keyId: 'apikey_test_1',
			store,
			runner,
			readStdin: async () => TEST_KEY
		});
		const code = await runMythos({
			action: 'run',
			args: [],
			prompt: 'Reply with OK',
			store,
			runner
		});
		expect(code).toBe(0);
		expect(JSON.parse(execRuns[0].stdinLine)).toEqual({
			apiKey: TEST_KEY,
			model: 'claude-mythos-5-2',
			args: ['-p', 'Reply with OK']
		});
	});
});

test('renderMythosRotatePlist configures LaunchAgent with core dumps disabled', () => {
	const plist = renderMythosRotatePlist('/usr/local/bin/harness', '/tmp/rotate.log');
	expect(plist).toContain('<string>mythos</string>');
	expect(plist).toContain('<string>--if-due</string>');
	expect(plist).toContain('<key>Core</key>');
	expect(mythosPlistPath('/Users/example')).toBe(
		'/Users/example/Library/LaunchAgents/com.danielfugere.harness-mythos-rotate.plist'
	);
});
