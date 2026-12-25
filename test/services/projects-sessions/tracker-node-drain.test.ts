import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { openSqlite } from '../../../src/adapters/development-tooling/openSqlite';
import { TrackerServeCommand } from '../../../src/commands/projects-sessions/TrackerServeCommand';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerNodeService } from '../../../src/services/projects-sessions/TrackerNodeService';
import { assertTrackerLegacyRollbackSafe } from '../../../src/services/projects-sessions/tracker-supervisor-service/assertTrackerLegacyRollbackSafe';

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

async function createFixture(root: string) {
	const [apiPort, syncPort] = [await freePort(), await freePort()];
	const database = join(root, 'tracker.db');
	const legacyFenceFile = join(root, 'fence');
	const syncSecretFile = join(root, 'sync');
	const configPath = join(root, 'tracker.json');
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
		configPath,
		JSON.stringify({
			version: 1,
			node: 'fixture-node',
			role: 'hub',
			apiPort,
			syncPort,
			database,
			legacyFenceFile,
			syncSecretFile,
			hostEffects: { mode: 'held' }
		}),
		{ mode: 0o600 }
	);
	const db = openSqlite(database);
	try {
		db.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);');
		ensureTrackerRunSchema(db);
		db.prepare(
			`INSERT INTO runs (id, item_id, auto_token, attempt, rung, cli, model, state, outcome, session_id, queued_at)
			 VALUES (231, '4wwmme1y95', 'tok-231', 1, 'default', 'codex', 'gpt-6.2-sol', 'finished', 'blocked', 'sess-231', 1000)`
		).run();
		db.prepare('INSERT INTO meta (k, v) VALUES (?, ?)').run(
			'harness_dispatch_run:231',
			JSON.stringify({ revision: 1 })
		);
	} finally {
		db.close();
	}
	return { database, configPath };
}

test('normal TrackerNodeService shutdown drains cleanly despite historical blocked native runs', async () => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'tracker-drain-')));
	chmodSync(root, 0o700);
	try {
		const { database, configPath } = await createFixture(root);
		const probe = `
import { TrackerNodeService } from './src/services/projects-sessions/TrackerNodeService';
import { loadTrackerNodeConfig } from './src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
const owner = await new TrackerNodeService().start(loadTrackerNodeConfig(process.argv[1]));
await owner.close();
`;
		const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
			let stderr = '';
			const child = spawn(bun, ['-e', probe, configPath], { stdio: ['ignore', 'ignore', 'pipe'] });
			child.stderr.setEncoding('utf8');
			child.stderr.on('data', (chunk) => (stderr += chunk));
			child.on('error', reject);
			child.on('exit', (code) => resolve({ code, stderr }));
		});
		expect(result.code, result.stderr).toBe(0);
		const db = openSqlite(database);
		try {
			expect(() => assertTrackerLegacyRollbackSafe(db)).toThrow(
				/Tracker rollback blocked by run 231/
			);
		} finally {
			db.close();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 15_000);

test('TrackerServeCommand logs phase and sanitized error cause on startup failure', async () => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'tracker-serve-log-')));
	chmodSync(root, 0o700);
	const start = vi
		.spyOn(TrackerNodeService.prototype, 'start')
		.mockRejectedValueOnce(new Error('lock held by incumbent pid'));
	const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
	try {
		const { configPath } = await createFixture(root);
		const code = await new TrackerServeCommand().run(['--config', configPath, '--role', 'hub']);
		expect(code).toBe(1);
		const line = stderr.mock.calls.flat().join(' ');
		expect(line).toContain('native service startup failed');
		expect(line).toContain('lock held by incumbent pid');
	} finally {
		start.mockRestore();
		stderr.mockRestore();
		rmSync(root, { recursive: true, force: true });
	}
});
