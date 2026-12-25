import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

const repo = join(import.meta.dirname, '..');
let root: string;
let server: Server;

beforeAll(async () => {
	root = mkdtempSync(join(tmpdir(), 'tracker-binary-'));
	const options = ['--compile', '--external=playwright-core', '--outfile', join(root, 'cli')];
	execFileSync('bun', ['build', 'src/cli/index.ts', ...options], {
		cwd: repo,
		stdio: 'ignore'
	});
	server = createServer((_, response) => {
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify({ node: 'fixture-node', role: 'hub', ops: 7 }));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const port = (server.address() as AddressInfo).port;
	writeFileSync(join(root, 'sync'), 'synthetic-tracker-sync-key', { mode: 0o600 });
	writeFileSync(
		join(root, 'tracker.json'),
		JSON.stringify({
			version: 1,
			node: 'fixture-node',
			role: 'hub',
			database: join(root, 'tracker.db'),
			apiPort: port,
			syncPort: port === 65535 ? port - 1 : port + 1,
			legacyFenceFile: join(root, 'fence'),
			syncSecretFile: join(root, 'sync')
		}),
		{ mode: 0o600 }
	);
}, 120_000);
afterAll(() => {
	server?.close();
	rmSync(root, { recursive: true, force: true });
});

/** Run from the repository, where a bundled "run me" block once took the command over. */
function status(): Promise<{ code: number | null; output: string }> {
	const child = spawn(join(root, 'cli'), ['tracker', 'status'], {
		cwd: repo,
		detached: true,
		env: {
			...process.env,
			HARNESS_TRACKER_CONFIG: join(root, 'tracker.json'),
			HARNESS_UNIT_PEER_HOME: join(root, 'units')
		}
	});
	let output = '';
	child.stdout.on('data', (data) => (output += data));
	child.stderr.on('data', (data) => (output += data));
	const overdue = setTimeout(() => process.kill(-child.pid!, 'SIGKILL'), 5000);
	return new Promise((resolve) =>
		child.on('close', (code) => {
			clearTimeout(overdue);
			resolve({ code, output });
		})
	);
}

test('a built binary answers tracker status within 5 seconds', async () => {
	const result = await status();
	expect(result).toMatchObject({ code: 0 });
	expect(result.output).toContain('fixture-node');
}, 30_000);
