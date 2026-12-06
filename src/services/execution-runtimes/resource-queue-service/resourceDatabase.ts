// @harness-uid u_fjag4sxuai
import { chmodSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { UnsupportedResourceQueueSchemaError } from './resourceDatabase.types';
import type { ResourceDatabase, Statement } from './resourceDatabase.types';
export type { ResourceDatabase, Statement } from './resourceDatabase.types';
/** Bun CLI and the Node desktop use the same SQLite file and transaction protocol. */
export function resourceDatabase(home: string): ResourceDatabase {
	mkdirSync(home, { recursive: true, mode: 0o700 });
	const require = createRequire(resolve(home, 'resource-loader.cjs')),
		path = join(home, 'queue.sqlite');
	const db: ResourceDatabase =
		'Bun' in globalThis
			? new (require('bun:sqlite').Database)(path)
			: nodeDatabase(require('node:sqlite').DatabaseSync, path);
	chmodSync(path, 0o600);
	db.exec('PRAGMA busy_timeout=3000;');
	try {
		initializeDatabase(db);
		return db;
	} catch (error) {
		db.close();
		throw error;
	}
}
function initializeDatabase(db: ResourceDatabase): void {
	const version = userVersion(db);
	if (![0, 1].includes(version))
		throw new UnsupportedResourceQueueSchemaError('Unsupported resource queue schema');
	if (version === 1 && journalMode(db) === 'wal') return;
	enableWalMode(db);
	if (userVersion(db) === 0) ensureSchema(db);
}
function enableWalMode(db: ResourceDatabase): void {
	const deadline = Date.now() + 3000,
		waiter = new Int32Array(new SharedArrayBuffer(4));
	while (journalMode(db) !== 'wal') {
		try {
			db.exec('PRAGMA journal_mode=WAL;');
			return;
		} catch (error) {
			if (!isSqliteBusy(error) || Date.now() >= deadline) throw error;
			Atomics.wait(waiter, 0, 0, 20);
		}
	}
}
function ensureSchema(db: ResourceDatabase): void {
	db.exec('BEGIN IMMEDIATE');
	try {
		const version = userVersion(db);
		if (version === 0) {
			db.exec(
				'CREATE TABLE IF NOT EXISTS resource_jobs (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS resource_state (id TEXT PRIMARY KEY, data TEXT NOT NULL); PRAGMA user_version=1;'
			);
		} else if (version !== 1) {
			throw new UnsupportedResourceQueueSchemaError('Unsupported resource queue schema');
		}
		db.exec('COMMIT');
	} catch (error) {
		try {
			db.exec('ROLLBACK');
		} catch {
			// SQLite may already have rolled back on error.
		}
		throw error;
	}
}
function userVersion(db: ResourceDatabase): number {
	return (db.query('PRAGMA user_version').get() as { user_version: number }).user_version;
}
function journalMode(db: ResourceDatabase): string {
	return (db.query('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode;
}
function isSqliteBusy(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const sqlite = error as Error & { code?: string; errno?: number; errcode?: number };
	return sqlite.code === 'SQLITE_BUSY' || sqlite.errno === 5 || sqlite.errcode === 5;
}
function nodeDatabase(
	Database: new (path: string) => {
		exec(sql: string): unknown;
		prepare(sql: string): Statement;
		close(): void;
	},
	path: string
): ResourceDatabase {
	const db = new Database(path);
	return { exec: (sql) => db.exec(sql), query: (sql) => db.prepare(sql), close: () => db.close() };
}
