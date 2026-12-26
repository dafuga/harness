import { z } from 'zod';
import type {
	DatabaseFactories,
	RecordDriver,
	D1Binding,
	VerifiedAccount,
	RecordEndpoint
} from './recordEvents.types';
import { migration, databasePlan, identifier, path, recordTable } from './recordSchema';
import { accountRecords, RecordPermissionError } from './accountRecords';
import { recordDispatcher } from './recordDispatcher';
import { d1Driver } from './recordDrivers';
export { d1Driver, sqliteDriver, postgresDriver, pageShares } from './recordDrivers';
export { databasePlan, databaseSchema } from './recordSchema';
export type {
	DatabasePlan,
	DatabaseEvent,
	DatabaseFactories,
	RecordDriver,
	D1Binding,
	RecordEndpoint
} from './recordEvents.types';
// Host-only API. Resolve the owner before constructing a record ID. Never accept a factory from a request.
export function asyncRecords(driver: RecordDriver, raw: unknown, factories: DatabaseFactories) {
	const plan = databasePlan(raw);
	checkFactories(plan, factories);
	const { pg, run, write, dispatch } = recordWriter(driver, plan, factories);
	const db = {
		engine: driver.engine,
		migrate: () => driver.migrate(migration(plan, pg)),
		dispatch,
		async read<T>(id: string) {
			const [row] = await run(
				'SELECT revision,' +
					(pg ? 'payload::text' : 'payload') +
					' AS payload FROM ' +
					recordTable +
					' WHERE id=?',
				id
			);
			return row
				? { revision: Number(row.revision), payload: JSON.parse(String(row.payload)) as T }
				: null;
		},
		create: (id: string, payload: object) =>
			write(
				'INSERT INTO ' +
					recordTable +
					' (id,revision,payload) VALUES (?,0,?) ON CONFLICT(id) DO NOTHING RETURNING id',
				id,
				JSON.stringify(payload)
			),
		replace: (id: string, expected: number, payload: object) =>
			write(
				'UPDATE ' +
					recordTable +
					' SET payload=?,revision=revision+1 WHERE id=? AND revision=? RETURNING id',
				JSON.stringify(payload),
				id,
				String(expected)
			),
		remove: (id: string, expected: number) =>
			write(
				'DELETE FROM ' + recordTable + ' WHERE id=? AND revision=? RETURNING id',
				id,
				String(expected)
			)
	};
	return {
		...db,
		forAccount: (identity: {
			actor: string;
			owner: string;
			roles?: readonly string[];
			records?: readonly string[];
		}) => accountRecords(db, plan, identity)
	};
}

export function d1Records(db: D1Binding, plan: unknown, factories: DatabaseFactories) {
	return asyncRecords(d1Driver(db), plan, factories);
}
export class PendingDeliveryError extends Error {}

const edit = z.strictObject({
	revision: z.number().int().nonnegative().nullable(),
	changes: z.record(path, z.union([z.string().max(16384), z.number(), z.boolean(), z.null()])),
	unset: z.array(path).default([])
});

export function recordEndpoint(
	db: ReturnType<typeof asyncRecords>,
	access: {
		authorize: (query: unknown, identity: VerifiedAccount) => { records: readonly string[] } | null;
	}
): RecordEndpoint {
	return async (request, identity) => {
		const url = new URL(request.url);
		const params = url.searchParams;
		const page = params.get('page'),
			collection = params.get('collection'),
			id = params.get('id');
		if (
			params.size !== 3 ||
			!page ||
			!collection ||
			!identifier.safeParse(collection).success ||
			!id ||
			!/^[a-zA-Z0-9_-]{1,150}$/.test(id)
		)
			return null;
		const grants = access.authorize({ page }, identity);
		if (!grants?.records.length) return null;
		const account = db.forAccount({ ...identity, records: grants.records });
		const reply = (body: unknown, status = 200) =>
			Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
		if (request.method === 'GET') {
			const result = await account.read(collection, id, true);
			return result ? reply(result) : null;
		}
		if (
			request.method !== 'POST' ||
			request.headers.get('origin') !== url.origin ||
			request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json'
		)
			return null;
		const body = await request.text();
		if (body.length > 65536) return null;
		const parsed = edit.safeParse(JSON.parse(body));
		if (!parsed.success) return null;
		const { revision, changes, unset } = parsed.data;
		try {
			const applied = await account.write(collection, id, revision, changes, unset);
			return applied
				? reply({ applied: true, revision: revision === null ? 0 : revision + 1 })
				: reply({ applied: false }, 409);
		} catch (cause) {
			if (cause instanceof RecordPermissionError) return null;
			if (cause instanceof PendingDeliveryError)
				return reply(
					{ applied: true, revision: revision === null ? 0 : revision + 1, pending: true },
					202
				);
			throw cause;
		}
	};
}

function recordWriter(
	driver: RecordDriver,
	plan: ReturnType<typeof databasePlan>,
	factories: DatabaseFactories
) {
	const pg = driver.engine === 'postgresql';
	const run = async (sql: string, ...values: string[]) => {
		let n = 0;
		return driver.query(pg ? sql.replaceAll('?', () => '$' + ++n) : sql, values);
	};
	const dispatch = recordDispatcher(plan, factories, run);
	// A failed callback cannot undo a committed record. The next drain retries the same event ID.
	async function write(sql: string, ...args: string[]) {
		const applied = (await run(sql, ...args)).length === 1;
		if (applied && plan.triggers.length) {
			try {
				await dispatch();
			} catch (cause) {
				throw new PendingDeliveryError('Record committed. Factory delivery pending.', { cause });
			}
		}
		return applied;
	}
	return { pg, run, write, dispatch };
}

function checkFactories(plan: ReturnType<typeof databasePlan>, factories: DatabaseFactories) {
	for (const { factory } of plan.triggers)
		if (!Object.hasOwn(factories, factory) || typeof factories[factory] !== 'function')
			throw Error('Unregistered factory ' + factory);
}
