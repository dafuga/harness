// @harness-uid u_ebctvt6pzb
import { sqliteRecords, postgresRecords, table } from '../packages/engine/src/index';
import { Database } from 'bun:sqlite';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SqliteAdapter } from '../src/adapters/development-tooling/SqliteAdapter';
import type { RecordDatabase } from './DesignFactory.database.types';

export function sqlite(file: string): RecordDatabase {
	const db = new Database(file, { create: true, strict: true });
	const store = new SqliteAdapter(db, [
		{
			table,
			fields: { id: { type: 'string' }, revision: { type: 'number' }, payload: { type: 'json' } }
		}
	]);
	store.createTables();
	store.assertModels();
	return sqliteRecords(store, () => db.close());
}

// The test adapter talks only to a private socket. It never resolves PGHOST or a connection string.
const postgresApp = '/Applications/Postgres.app/Contents/Versions/latest/bin';
const program = (name: string) =>
	existsSync(join(postgresApp, name)) ? join(postgresApp, name) : name;
const pgEnv = { PATH: process.env.PATH, LC_ALL: 'C', PGCONNECT_TIMEOUT: '4' };
export function socketQuery(socket: string) {
	function sql(text: string, params: Record<string, string> = {}) {
		return execFileSync(
			program('psql'),
			[
				'-X',
				'-qAtw',
				'-v',
				'ON_ERROR_STOP=1',
				'-h',
				socket,
				'-U',
				'spike',
				'-d',
				'postgres',
				...Object.entries(params).flatMap(([key, value]) => ['-v', key + '=' + value])
			],
			{ env: pgEnv, input: text + ';\n', encoding: 'utf8', timeout: 8000 }
		).trim();
	}
	return sql;
}

/** A new cluster per test. A short private socket path fits macOS's Unix socket limit. */
export async function withPostgres(
	run: (open: () => RecordDatabase, socket: string) => Promise<void>
) {
	const home = mkdtempSync('/tmp/harness-plans-');
	const data = join(home, 'cluster');
	const execute = (bin: string, args: string[]) =>
		execFileSync(program(bin), args, { env: pgEnv, timeout: 30000, stdio: 'pipe' });
	try {
		if (statSync(home).mode & 0o077) throw Error('Expected private test directory');
		execute('initdb', [
			'-D',
			data,
			'-U',
			'spike',
			'--no-sync',
			'--locale=C',
			'-E',
			'UTF8',
			'--auth-local=trust',
			'--auth-host=reject'
		]);
		execute('pg_ctl', [
			'-D',
			data,
			'-l',
			join(home, 'server.log'),
			'-o',
			"-c listen_addresses='' -k " + home,
			'-w',
			'start'
		]);
		await run(() => postgresRecords(socketQuery(home)), home);
	} finally {
		if (existsSync(join(data, 'postmaster.pid')))
			execute('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
		rmSync(home, { recursive: true });
		if (existsSync(home)) throw Error('Test cluster cleanup failed');
	}
}
