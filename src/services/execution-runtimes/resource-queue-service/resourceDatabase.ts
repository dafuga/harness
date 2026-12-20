// @harness-uid u_fjag4sxuai
import { chmodSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import {
	ResourceQueueWalTimeoutError,
	UnsupportedResourceQueueSchemaError
} from './resourceDatabase.types';
import type { ResourceDatabase, Statement } from './resourceDatabase.types';
export type { ResourceDatabase, Statement } from './resourceDatabase.types';

const busyTimeoutMs = 3000;

/** Bun CLI and the Node desktop use the same SQLite file and transaction protocol. */
export function resourceDatabase(home: string): ResourceDatabase {
	mkdirSync(home, { recursive: true, mode: 0o700 });
	const require = createRequire(resolve(home, 'resource-loader.cjs')),
		path = join(home, 'queue.sqlite');
	const db: ResourceDatabase =
		'Bun' in globalThis
			? new (require('bun:sqlite').Database)(path)
			: nodeDatabase(require('node:sqlite').DatabaseSync, path);
	try {
		chmodSync(path, 0o600);
		initializeQueue(db);
		return db;
	} catch (error) {
		try {
			db.close();
		} catch {
			// Preserve the initialization error.
		}
		throw error;
	}
}

function initializeQueue(db: ResourceDatabase) {
	db.exec(`PRAGMA busy_timeout=${busyTimeoutMs};`);
	const { user_version: version } = db.query('PRAGMA user_version').get() as {
		user_version: number;
	};
	if (version !== 0 && version !== 1)
		throw new UnsupportedResourceQueueSchemaError('Unsupported resource queue schema');
	enableWal(db);
	db.exec(
		'CREATE TABLE IF NOT EXISTS resource_jobs (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS resource_state (id TEXT PRIMARY KEY, data TEXT NOT NULL);'
	);
	if (version === 0) db.exec('PRAGMA user_version=1;');
}

function enableWal(db: ResourceDatabase) {
	// A journal mode change can decline or return SQLITE_BUSY without invoking the busy handler.
	const deadline = performance.now() + busyTimeoutMs;
	const pause = new Int32Array(new SharedArrayBuffer(4));
	while (true) {
		try {
			const { journal_mode: mode } = db.query('PRAGMA journal_mode=WAL').get() as {
				journal_mode: string;
			};
			if (mode === 'wal') return;
		} catch (error) {
			if (!isBusy(error) || performance.now() >= deadline) throw error;
		}
		const remaining = deadline - performance.now();
		if (remaining <= 0)
			throw new ResourceQueueWalTimeoutError('Timed out enabling WAL for the resource queue.');
		Atomics.wait(pause, 0, 0, Math.min(25, remaining));
	}
}

function isBusy(error: unknown): boolean {
	if (typeof error !== 'object' || error === null) return false;
	const { code, errcode, errno } = error as { code?: string; errcode?: number; errno?: number };
	if (code === 'SQLITE_BUSY') return true;
	const numeric = errcode ?? errno;
	return typeof numeric === 'number' && (numeric & 0xff) === 5; // SQLITE_BUSY, including extended codes.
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
