import { createHash } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import type { SqliteDatabase, SqliteValue } from '../../src/core/development-tooling/sqliteTypes';
import type { TrackerHubBundleChunk } from './exportBundle.types';

export function queryNumber(db: SqliteDatabase, sql: string): number {
	const row = db.prepare(sql).get() as { n: number } | undefined;
	return Number(row?.n ?? 0);
}

export function splitNdjsonLines(text: string): string[] {
	const trimmed = text.trimEnd();
	return trimmed ? trimmed.split('\n') : [];
}

export function writePrivateAtomic(path: string, content: string | Buffer): void {
	const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
	writeFileSync(tmp, content, { mode: 0o600 });
	renameSync(tmp, path);
}

export function writeNdjsonChunk(
	absolutePath: string,
	relativePath: string,
	table: string,
	rows: readonly unknown[]
): TrackerHubBundleChunk {
	const payload = rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
	const buffer = Buffer.from(payload, 'utf8');
	writePrivateAtomic(absolutePath, buffer);
	const sha256 = createHash('sha256').update(buffer).digest('hex');
	return { file: relativePath, table, count: rows.length, bytes: buffer.length, sha256 };
}

export function toSqliteScalar(value: unknown): SqliteValue {
	if (value == null) return null;
	if (typeof value === 'boolean') return value ? 1 : 0;
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
		return value;
	}
	return JSON.stringify(value);
}

export function runTransaction(db: SqliteDatabase, fn: () => void): void {
	db.exec('BEGIN IMMEDIATE');
	try {
		fn();
		db.exec('COMMIT');
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}
