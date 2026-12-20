import { createRequire } from 'node:module';
import type { Database as BunDatabase } from 'bun:sqlite';

const require = createRequire(import.meta.url);

/** Load bun:sqlite lazily so node-targeted CLI bundles emit no static bun: import. */
export function openCheckSqlite(
	path: string,
	options?: ConstructorParameters<typeof BunDatabase>[1]
): BunDatabase {
	const { Database } = require('bun:sqlite') as { Database: typeof BunDatabase };
	return new Database(path, options);
}
