import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import { cleanup, track } from '../gatedRuns';

/** Installs a disposable browser driver and real kernel peer binding for the CLI process. */
export function installedBroker(directory: string, deviceId: string) {
	const root = realpathSync(directory);
	const driver = join(root, 'driver.mjs');
	const peerBinary = join(root, 'peer.node');
	const cli = join(root, 'harness.mjs');
	const agentDir = join(root, 'agent');
	const agentSocket = join(agentDir, 'socket');
	const journal = join(root, 'journal');
	mkdirSync(agentDir, { mode: 0o700 });
	execFileSync('bash', ['deploy/vault/build-peer.sh', peerBinary]);
	const options = ['--target=node', '--external=playwright-core', `--outfile=${cli}`];
	execFileSync('bun', ['build', 'src/cli/index.ts', ...options]);
	writeFileSync(
		driver,
		`
		import { appendFileSync } from 'node:fs';
		const note = (event) => appendFileSync(${JSON.stringify(journal)}, event + '\\n');
		export default {
			peerBinary: ${JSON.stringify(peerBinary)},
			agentSocket: ${JSON.stringify(agentSocket)},
			deviceId: ${JSON.stringify(deviceId)},
			cleanup: {
				revokeInput: async () => note('revoked'),
				disposeForm: async () => note('disposed'),
				verifyResult: async () => false
			},
			reviewedRead: async () => 'MOCK reviewed result',
			reviewedField: () => undefined,
			submitField: async () => { throw new Error('No synthetic field offered'); }
		};
	`,
		{ mode: 0o600 }
	);
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	return {
		agentSocket,
		journal: () => readFileSync(journal, 'utf8'),
		makeUnsafe: () => chmodSync(driver, 0o666),
		/** Runs the install step's key command and returns what it prints. */
		installKey: (state: string) => {
			const args = [cli, 'credential', 'executor-key', '--state', state];
			const env = { ...process.env, HARNESS_ANALYTICS_DISABLED: '1' };
			const printed = execFileSync(process.execPath, args, { env, encoding: 'utf8' });
			return (JSON.parse(printed) as { publicKey: string }).publicKey;
		},
		start: (args: string[]) =>
			start(cli, [
				...args,
				'--private-browser-driver',
				driver,
				'--private-browser-agent-uid',
				String(agentUid)
			])
	};
}

function start(cli: string, args: string[]) {
	const child = track(
		spawn(process.execPath, [cli, 'credential', ...args], {
			env: { ...process.env, HARNESS_ANALYTICS_DISABLED: '1' },
			stdio: ['ignore', 'pipe', 'pipe']
		})
	);
	let stdout = '';
	let stderr = '';
	child.stdout.on('data', (data: Buffer) => (stdout += data.toString()));
	child.stderr.on('data', (data: Buffer) => (stderr += data.toString()));
	const closed = new Promise<number | null>((done) => child.once('close', done));
	return {
		waitForStart: () =>
			Promise.race([
				vi.waitFor(() => expect(stdout).toContain('"listening"'), { timeout: 8_000 }),
				closed.then(() => {
					throw new Error(`Executor exited before listening: ${stderr.trim()}`);
				})
			]),
		closed,
		stderr: () => stderr,
		stop: async () => {
			await cleanup(2_000);
			return closed;
		}
	};
}
