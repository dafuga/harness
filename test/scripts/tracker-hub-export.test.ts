import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { openSqlite } from '../../src/adapters/development-tooling/openSqlite';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { exportTrackerHubBundle } from '../../scripts/tracker-hub-migration/exportBundle';
import {
	importTrackerHubBundle,
	verifyTrackerHubBundle
} from '../../scripts/tracker-hub-migration/importBundle';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

function seedSampleDb(sourcePath: string, dbId: string): void {
	const db = openSqlite(sourcePath, false);
	let nowMs = 1_760_000_000_000;
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', {
		databaseId: () => dbId,
		now: () => (nowMs += 1000)
	});
	store.appendLocal({
		itemId: 'item000001',
		fields: { title: 'Move hub to Cloudflare', status: 'open', created_at: '2026-12-17T16:00:00Z' }
	});
	store.appendLocal({
		itemId: 'item000001',
		fields: { 'note+': 'First progress note', status: 'in_progress' }
	});
	store.appendLocal({
		itemId: 'item000002',
		fields: { title: 'Switch spokes', status: 'open', 'note+': 'Spoke note' }
	});
	store.writeMeta({
		due_scheduler_policy: '{"enabled":true}',
		hub_db_id: 'old-hub-id',
		pull_cursor: '99',
		pushed_seq: '99',
		push_all: '0'
	});
	db.close();
}

function assertImportedState(targetPath: string): void {
	const targetDb = openSqlite(targetPath, true);
	try {
		const item = targetDb
			.prepare('SELECT id, title, status FROM items WHERE id = ?')
			.get('item000001') as { id: string; title: string; status: string };
		expect(item).toEqual({
			id: 'item000001',
			title: 'Move hub to Cloudflare',
			status: 'in_progress'
		});
		const policy = targetDb
			.prepare("SELECT v FROM meta WHERE k = 'due_scheduler_policy'")
			.get() as { v: string };
		expect(policy.v).toBe('{"enabled":true}');
		expect(targetDb.prepare("SELECT v FROM meta WHERE k = 'pull_cursor'").get()).toBeUndefined();
	} finally {
		targetDb.close();
	}
}

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

test('exports chunked ops and meta, strips spoke cursors, and round-trips into SQLite', () => {
	const root = makeTempDir('tracker-hub-export-');
	const sourcePath = join(root, 'source.db');
	const bundleDir = join(root, 'bundle');
	const targetPath = join(root, 'target.db');
	const dbId = '14b3e7f8-9549-4211-8c1d-ea439feb5af5';
	seedSampleDb(sourcePath, dbId);

	const exported = exportTrackerHubBundle({
		sourceDbPath: sourcePath,
		outputDir: bundleDir,
		chunkSize: 2,
		now: () => new Date('2026-12-17T17:00:00.000Z')
	});

	expect(exported.manifest.dbId).toBe(dbId);
	expect(exported.manifest.maxSeq).toBe(3);
	expect(exported.manifest.counts).toMatchObject({ ops: 3, items: 2, item_notes: 2 });
	expect(exported.manifest.excludedMetaKeys).toEqual([
		'hub_db_id',
		'pull_cursor',
		'push_all',
		'pushed_seq'
	]);
	const opsChunks = exported.manifest.chunks.filter((chunk) => chunk.table === 'ops');
	expect(opsChunks).toHaveLength(2);
	expect(opsChunks[0]).toMatchObject({ count: 2, firstSeq: 1, lastSeq: 2 });
	expect(opsChunks[1]).toMatchObject({ count: 1, firstSeq: 3, lastSeq: 3 });

	const imported = importTrackerHubBundle(bundleDir, targetPath);
	expect(imported.verification.ok).toBe(true);
	expect(imported.importedOps).toBe(3);
	expect(imported.verification.actual).toEqual({
		dbId,
		maxSeq: 3,
		ops: 3,
		items: 2,
		item_notes: 2
	});
	assertImportedState(targetPath);

	const reimported = importTrackerHubBundle(bundleDir, targetPath);
	expect(reimported.importedOps).toBe(0);
	expect(reimported.verification.ok).toBe(true);
});

test('rejects a bundle if any chunk file is tampered with', () => {
	const root = makeTempDir('tracker-hub-tamper-');
	const sourcePath = join(root, 'source.db');
	const bundleDir = join(root, 'bundle');

	const db = openSqlite(sourcePath, false);
	const store = new TrackerPersistenceService(db, 'dcnuc3', {
		databaseId: () => 'db-tamper-check'
	});
	store.appendLocal({ itemId: 'item1', fields: { title: 'Original' } });
	db.close();

	exportTrackerHubBundle({ sourceDbPath: sourcePath, outputDir: bundleDir });
	expect(verifyTrackerHubBundle(bundleDir).dbId).toBe('db-tamper-check');

	const chunkPath = join(bundleDir, 'chunks', 'ops-0001.ndjson');
	const original = readFileSync(chunkPath, 'utf8');
	writeFileSync(chunkPath, original.replace('Original', 'Tampered'), { mode: 0o600 });
	expect(() => verifyTrackerHubBundle(bundleDir)).toThrow(/Checksum mismatch/);
});
