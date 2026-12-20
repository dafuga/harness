// @harness-uid u_sbz3zzk4fx
import { openCheckSqlite } from './checkSqlite';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

function identity(file: string) {
	const stat = lstatSync(file);
	if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.nlink !== 1)
		throw new Error('Untrusted queue file');
	for (const suffix of ['-journal', '-wal', '-shm']) {
		if (lstatSync(file + suffix, { throwIfNoEntry: false }))
			throw new Error('Unsettled SQLite state');
	}
	return [stat.dev, stat.ino].join('/');
}

function idle(file: string) {
	const queue = openCheckSqlite(file, { readonly: true });
	try {
		queue.exec('PRAGMA busy_timeout=0; PRAGMA trusted_schema=OFF');
		const table = queue
			.query(
				"SELECT 1 FROM sqlite_schema WHERE name='requests' AND type='table' AND sql LIKE 'CREATE TABLE %'"
			)
			.get();
		if (
			!table ||
			queue.query('SELECT id, request FROM requests WHERE result IS NULL LIMIT 1').get()
		)
			throw new Error('Local requests waiting or invalid queue');
	} finally {
		queue.close();
	}
}

// Use the same writer reservation as CheckQueue.work, without creating or migrating either database.
export async function withIdleQueue(state: string, work: (check: () => void) => Promise<void>) {
	const file = join(state, 'queue.sqlite');
	const latch = join(state, 'worker.sqlite');
	const queueId = identity(file);
	const latchId = identity(latch);
	const db = openCheckSqlite(latch, { readwrite: true, create: false });
	const check = () => {
		if (identity(latch) !== latchId || identity(file) !== queueId)
			throw new Error('Queue files changed');
		idle(file);
	};
	try {
		// No writes. A connection-local memory journal avoids even a transient journal beside the empty latch.
		const mode = db.query('PRAGMA journal_mode').get() as { journal_mode: string };
		if (mode.journal_mode !== 'delete') throw new Error('Unexpected worker latch mode');
		db.exec('PRAGMA busy_timeout=0; PRAGMA journal_mode=MEMORY; BEGIN IMMEDIATE');
		check();
		await work(check);
	} finally {
		db.close();
	}
}
