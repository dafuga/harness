import { uploadSnapshot } from '../../scripts/tracker-hub-migration/uploadSnapshot';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { openSqlite } from '../../src/adapters/development-tooling/openSqlite';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const cli = fileURLToPath(new URL('../../scripts/tracker-hub-export.ts', import.meta.url));
let root: string;

function run(...args: string[]) {
	const env = { ...process.env, TRACKER_HUB_IMPORT_TOKEN: '' };
	return spawnSync('bun', [cli, ...args], { encoding: 'utf8', env });
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'tracker-hub-cli-'));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('the export command writes a bundle that it can verify and import', async () => {
	const source = join(root, 'source.db');
	const bundle = join(root, 'bundle');
	const db = openSqlite(source, false);
	const store = new TrackerPersistenceService(db, 'dcnuc3', { databaseId: () => 'cli-db' });
	store.appendLocal({ itemId: 'item000001', fields: { title: 'Synthetic', status: 'open' } });
	db.exec(`UPDATE items SET sensitive = '1', clocks = '{"sensitive":"source-clock"}'`);
	db.exec('CREATE TABLE migration_probe(id INTEGER PRIMARY KEY, detail TEXT)');
	db.exec("INSERT INTO migration_probe VALUES (7, 'off-journal')");
	db.close();

	const exported = run('--db', source, '--out', bundle, '--json');
	expect(exported.stderr).toBe('');
	expect(exported.status).toBe(0);
	expect(JSON.parse(exported.stdout)).toMatchObject({ manifest: { dbId: 'cli-db', maxSeq: 1 } });

	const fetchImpl = async () => Response.json({ count: 2, columns: {} });
	await expect(
		uploadSnapshot(bundle, 'test', {
			url: 'https://fixture.invalid',
			token: 'test',
			fetchImpl: Object.assign(fetchImpl, { preconnect: fetch.preconnect })
		})
	).rejects.toThrow(/Snapshot (count|column) mismatch/);
	const verified = run('--out', bundle, '--verify-only', '--json');
	expect(verified.status).toBe(0);
	expect(JSON.parse(verified.stdout)).toMatchObject({ verified: true });

	const imported = run('--out', bundle, '--import-into', join(root, 'target.db'), '--json');
	expect(imported.status).toBe(0);
	expect(JSON.parse(imported.stdout)).toMatchObject({ verification: { ok: true } });
	const target = openSqlite(join(root, 'target.db'), true);
	try {
		expect(target.prepare('SELECT sensitive, clocks FROM items').get()).toEqual({
			sensitive: '1',
			clocks: '{"sensitive":"source-clock"}'
		});
		expect(target.prepare('SELECT * FROM migration_probe').get()).toEqual({
			id: 7,
			detail: 'off-journal'
		});
	} finally {
		target.close();
	}
});

test('the export command refuses to upload without a token and explains missing options', () => {
	const upload = run('--out', join(root, 'bundle'), '--upload-url', 'http://127.0.0.1:9');
	expect(upload.status).toBe(1);
	expect(upload.stderr).toContain('TRACKER_HUB_IMPORT_TOKEN is required');
	const usage = run();
	expect(usage.status).toBe(1);
	expect(usage.stderr).toContain('Usage: bun scripts/tracker-hub-export.ts');
});
