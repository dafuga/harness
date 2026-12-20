import type { SqliteValue } from '../../src/core/development-tooling/sqliteTypes';

export interface Column {
	name: string;
	type: string;
}

export type Row = Record<string, SqliteValue>;
