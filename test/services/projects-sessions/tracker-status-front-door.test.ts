import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const bun =
	[
		'/opt/homebrew/bin/bun',
		join(homedir(), '.bun/bin/bun'),
		join(homedir(), '.local/bin/bun')
	].find(existsSync) ?? 'bun';

async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			server.close(() => resolve(port));
		});
	});
}

const probe = `
import { TrackerNodeService } from './src/services/projects-sessions/TrackerNodeService';
import { loadTrackerNodeConfig } from './src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
const config = loadTrackerNodeConfig(process.argv[1]);
const owner = await new TrackerNodeService().start(config);
const base = \`http://127.0.0.1:\${owner.port}\`;
// Warm the initial /status snapshot while the main thread is free.
const warm = await fetch(base + '/status');
if (!warm.ok) throw new Error('warm status failed: ' + warm.status);
console.log(JSON.stringify({ port: owner.port, pid: owner.pid }));
// Freeze the main event loop synchronously for 1800ms (simulates kernel pread / posix_spawn).
const freeze = new Int32Array(new SharedArrayBuffer(4));
Atomics.wait(freeze, 0, 0, 1800);
await owner.close();
`;

async function createConfig(root: string): Promise<string> {
	const [apiPort, syncPort] = [await freePort(), await freePort()];
	const database = join(root, 'tracker.db');
	const legacyFenceFile = join(root, 'fence');
	const syncSecretFile = join(root, 'sync');
	const file = join(root, 'tracker.json');
	writeFileSync(database, '', { mode: 0o600 });
	writeFileSync(syncSecretFile, 'synthetic-tracker-sync-key', { mode: 0o600 });
	writeFileSync(
		legacyFenceFile,
		JSON.stringify({
			version: 1,
			checkpoint: 'fixture',
			node: 'fixture-node',
			role: 'hub',
			database,
			apiPort,
			syncPort,
			legacyAutostart: 'disabled'
		}),
		{ mode: 0o600 }
	);
	writeFileSync(
		file,
		JSON.stringify({
			version: 1,
			node: 'fixture-node',
			role: 'hub',
			apiPort,
			syncPort,
			database,
			syncSecretFile,
			legacyFenceFile,
			hostEffects: { mode: 'held' }
		}),
		{ mode: 0o600 }
	);
	return file;
}

async function readPort(child: ReturnType<typeof spawn>): Promise<{ port: number; pid: number }> {
	return new Promise((resolve, reject) => {
		let stdout = '';
		let stderr = '';
		child.stdout?.on('data', (chunk) => {
			stdout += String(chunk);
			for (const line of stdout.split('\n')) {
				if (line.trim().startsWith('{')) {
					resolve(JSON.parse(line.trim()) as { port: number; pid: number });
					return;
				}
			}
		});
		child.stderr?.on('data', (chunk) => (stderr += String(chunk)));
		child.once('exit', (code) => reject(new Error(`probe exited ${code}: ${stderr}`)));
		child.once('error', reject);
	});
}

test('TrackerNodeService serves /health and /status within 1s while main thread is frozen', async () => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-status-frontdoor-')));
	chmodSync(root, 0o700);
	const configFile = await createConfig(root);
	const child = spawn(bun, ['-e', probe, configFile], { stdio: ['ignore', 'pipe', 'pipe'] });
	try {
		const { port, pid } = await readPort(child);
		await new Promise((done) => setTimeout(done, 80));
		const t0 = performance.now();
		const health = await fetch(`http://127.0.0.1:${port}/health`, {
			signal: AbortSignal.timeout(2500)
		});
		const healthMs = performance.now() - t0;
		const t1 = performance.now();
		const status = await fetch(`http://127.0.0.1:${port}/status`, {
			signal: AbortSignal.timeout(2500)
		});
		const statusMs = performance.now() - t1;
		expect(health.status).toBe(200);
		expect(healthMs).toBeLessThan(200);
		expect(status.status).toBe(200);
		expect(statusMs).toBeLessThan(1000);
		expect(await status.json()).toMatchObject({ node: 'fixture-node', role: 'hub', pid });
	} finally {
		child.kill('SIGTERM');
		rmSync(root, { recursive: true, force: true });
	}
});
