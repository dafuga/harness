import { z } from 'zod';

const identifier = z
	.string()
	.regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/)
	.refine((v) => v !== 'prototype' && !Object.hasOwn(Object.prototype, v));
const path = z
	.string()
	.refine(
		(v) => v.split('.').length <= 10 && v.split('.').every((s) => identifier.safeParse(s).success)
	);
const change = z.enum(['added', 'changed', 'deleted']);
const permission = z.union([
	z.enum(['owner', 'never']),
	z.string().regex(/^role\.[a-zA-Z][a-zA-Z0-9_]*$/)
]);
const model = z.strictObject({
	version: z.literal(1),
	roles: z
		.record(
			z
				.string()
				.regex(/^[a-zA-Z0-9][a-zA-Z0-9.:_-]{0,190}$/)
				.refine((v) => !Object.hasOwn(Object.prototype, v) && v !== 'prototype'),
			z.array(identifier)
		)
		.default({}),
	fields: z.array(
		z.strictObject({
			collection: identifier,
			field: path,
			read: permission,
			write: permission
		})
	),
	triggers: z.array(
		z.strictObject({ collection: identifier, field: path, event: change, factory: identifier })
	)
});
export type DatabasePlan = z.infer<typeof model>;
export type DatabaseEvent = {
	id: string;
	record: string;
	collection: string;
	field: string;
	event: z.infer<typeof change>;
	factory: string;
	before?: unknown;
	after?: unknown;
};
export type DatabaseFactories = Record<string, (event: DatabaseEvent) => void | Promise<void>>;
export function databasePlan(raw: unknown) {
	const plan = model.parse(raw);
	const fields = new Set(plan.fields.map((x) => x.collection + '.' + x.field));
	if (fields.size !== plan.fields.length) throw Error('Duplicate database field');
	for (const name of fields) {
		const parts = name.split('.');
		while (parts.length > 2) {
			parts.pop();
			if (fields.has(parts.join('.'))) throw Error('Overlapping database paths');
		}
	}
	const seen = new Set<string>();
	for (const rule of plan.triggers) {
		if (!fields.has(rule.collection + '.' + rule.field)) throw Error('Missing field permissions');
		const key = JSON.stringify(rule);
		if (seen.has(key)) throw Error('Duplicate database trigger');
		seen.add(key);
	}
	return plan;
}
type Statement = { sql: string; values?: string[] };
export type RecordDriver = {
	engine: 'd1' | 'sqlite' | 'postgresql';
	query: (sql: string, values: string[]) => Promise<Record<string, unknown>[]>;
	// Apply schema changes all together, including removal of superseded triggers.
	migrate: (statements: Statement[]) => Promise<void>;
};
const recordTable = 'spike_records';
const queue = 'harness_record_events';
export function databaseSchema(raw: unknown, engine: RecordDriver['engine']) {
	return migration(databasePlan(raw), engine === 'postgresql').map((step) => step.sql);
}
function migration(plan: DatabasePlan, pg: boolean): Statement[] {
	const ddl = [
		'CREATE TABLE IF NOT EXISTS ' +
			recordTable +
			' (id text PRIMARY KEY, revision bigint NOT NULL,payload ' +
			(pg ? 'jsonb' : 'text') +
			' NOT NULL)',
		'CREATE TABLE IF NOT EXISTS ' +
			queue +
			' (seq ' +
			(pg ? 'bigserial PRIMARY KEY' : 'integer PRIMARY KEY AUTOINCREMENT') +
			', id text NOT NULL UNIQUE, record text NOT NULL, collection text NOT NULL, field text NOT NULL, event text NOT NULL, factory text NOT NULL, prior text, current_value text, lease text, expires bigint NOT NULL DEFAULT 0)'
	];
	// Only validated identifiers and enum literals are interpolated. All record data stays in SQL.
	for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
		const name = 'harness_record_' + action.toLowerCase();
		ddl.push('DROP TRIGGER IF EXISTS ' + name + (pg ? ' ON ' + recordTable : ''));
		const row = action === 'DELETE' ? 'OLD' : 'NEW';
		const statements = [];
		for (const { collection, field, event, factory } of plan.triggers) {
			if (
				(action === 'DELETE' && event !== 'deleted') ||
				(action === 'INSERT' && event !== 'added')
			)
				continue;
			const value = (source: string) =>
				pg
					? '(' + source + ".payload #> '{" + field.replaceAll('.', ',') + "}')"
					: source + ".payload -> '$." + field + "'";
			const prev = action === 'INSERT' ? 'NULL' : value('OLD');
			const next = action === 'DELETE' ? 'NULL' : value('NEW');
			const when =
				event === 'added'
					? prev + ' IS NULL AND ' + next + ' IS NOT NULL'
					: event === 'deleted'
						? next + ' IS NULL AND ' + prev + ' IS NOT NULL'
						: prev + ' IS NOT NULL AND ' + next + ' IS NOT NULL AND ' + prev + ' <> ' + next;
			const uuid = pg ? 'gen_random_uuid()::text' : 'lower(hex(randomblob(16)))';
			const asText = (val: string) => (pg ? val + '::text' : val);
			statements.push(`INSERT INTO ${queue}(id,record,collection,field,event,factory,prior,current_value)
 SELECT ${uuid},${row}.id,'${collection}','${field}','${event}','${factory}',${asText(prev)},${asText(next)}
 WHERE substr(${row}.id,1,${collection.length + 1})='${collection}/' AND ${when};`);
		}
		if (!statements.length) continue;
		if (pg)
			ddl.push(
				`CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${statements.join('\n')} RETURN NULL; END; $$`
			);
		ddl.push(
			`CREATE TRIGGER ${name} AFTER ${action} ON ${recordTable} FOR EACH ROW ` +
				(pg ? 'EXECUTE FUNCTION ' + name + '()' : 'BEGIN ' + statements.join('\n') + ' END')
		);
	}
	return ddl.map((sql) => ({ sql }));
}
// Host-only API. Resolve the owner before constructing a record ID. Never accept a factory from a request.
export function asyncRecords(driver: RecordDriver, raw: unknown, factories: DatabaseFactories) {
	const plan = databasePlan(raw);
	for (const { factory } of plan.triggers)
		if (!Object.hasOwn(factories, factory) || typeof factories[factory] !== 'function')
			throw Error('Unregistered factory ' + factory);
	const pg = driver.engine === 'postgresql';
	const run = async (sql: string, ...values: string[]) => {
		let n = 0;
		return driver.query(pg ? sql.replaceAll('?', () => '$' + ++n) : sql, values);
	};
	async function dispatch(limit = 100) {
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
			throw Error('Invalid delivery limit');
		let delivered = 0;
		const failures: unknown[] = [];
		for (let attempt = 0; attempt < limit; attempt++) {
			const token = crypto.randomUUID();
			const now = Date.now();
			const [row] = await run(
				`UPDATE ${queue} SET lease=?, expires=? WHERE seq=(SELECT seq FROM ${queue} WHERE expires<=? ORDER BY seq LIMIT 1) AND expires<=? RETURNING *`,
				token,
				String(now + 60000),
				String(now),
				String(now)
			);
			if (!row) break;
			try {
				const rule = plan.triggers.find(
					(r) =>
						r.collection === row.collection &&
						r.field === row.field &&
						r.event === row.event &&
						r.factory === row.factory
				);
				if (!rule) throw Error('Pending event requires a retired rule');
				const event = {
					...rule,
					id: String(row.id),
					record: String(row.record),
					...(row.prior !== null ? { before: JSON.parse(String(row.prior)) } : {}),
					...(row.current_value !== null ? { after: JSON.parse(String(row.current_value)) } : {})
				};
				await factories[rule.factory]!(event);
				await run(`DELETE FROM ${queue} WHERE id=? AND lease=?`, event.id, token);
				delivered++;
			} catch (error) {
				// Keep the one-minute lease. A broken callback must not block other accounts.
				failures.push(error);
			}
		}
		if (failures.length) throw new AggregateError(failures, 'Record delivery failed');
		return delivered;
	}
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
interface D1Statement {
	bind(...values: string[]): D1Statement;
	all(): Promise<{ results: Record<string, unknown>[] }>;
}
export interface D1Binding {
	prepare(sql: string): D1Statement;
	batch(statements: D1Statement[]): Promise<unknown>;
}
export function d1Driver(db: D1Binding): RecordDriver {
	return {
		engine: 'd1',
		async query(sql, values) {
			const stmt = db.prepare(sql);
			return (await (values.length ? stmt.bind(...values) : stmt).all()).results;
		},
		async migrate(ddl) {
			await db.batch(ddl.map((x) => db.prepare(x.sql)));
		}
	};
}
export function d1Records(db: D1Binding, plan: unknown, factories: DatabaseFactories) {
	return asyncRecords(d1Driver(db), plan, factories);
}
export function sqliteDriver(db: {
	query(sql: string): { all(...values: string[]): unknown[] };
	run(sql: string): unknown;
	transaction<T>(callback: () => T): () => T;
}): RecordDriver {
	return {
		engine: 'sqlite',
		async query(sql, args) {
			return db.query(sql).all(...args) as Record<string, unknown>[];
		},
		async migrate(ddl) {
			db.transaction(() => {
				for (const step of ddl) db.run(step.sql);
			})();
		}
	};
}
// Use one dedicated PostgreSQL connection for the entire migration.
export function postgresDriver(connection: {
	query(sql: string, values?: string[]): Promise<{ rows: Record<string, unknown>[] }>;
}): RecordDriver {
	return {
		engine: 'postgresql',
		async query(sql, values) {
			return (await connection.query(sql, values)).rows;
		},
		async migrate(ddl) {
			await connection.query('BEGIN');
			try {
				for (const step of ddl) await connection.query(step.sql);
				await connection.query('COMMIT');
			} catch (error) {
				await connection.query('ROLLBACK');
				throw error;
			}
		}
	};
}

// Resolve the actor, owner and their roles for this account on the server.
// Only this scoped view is intended for data requested by a page.
function accountRecords(
	db: {
		read<T>(id: string): Promise<{ revision: number; payload: T } | null>;
		create(id: string, data: object): Promise<boolean>;
		replace(id: string, expected: number, data: object): Promise<boolean>;
	},
	plan: DatabasePlan,
	identity: { actor: string; owner: string; roles?: readonly string[]; records?: readonly string[] }
) {
	const { actor, owner } = identity;
	const roles = new Set(identity.roles);
	const grants = identity.records ? new Set(identity.records) : null;
	const granted = (kind: string, collection: string, field: string) =>
		!grants || grants.has([kind, collection, field].join('.'));
	if (!actor || !owner) throw Error('Missing verified identity');
	const allowed = (rule: string) =>
		rule === 'owner' ? owner === actor : rule.startsWith('role.') && roles.has(rule.slice(5));
	const key = (collection: string, id: string) => {
		identifier.parse(collection);
		if (!id) throw Error('Missing record ID');
		return [collection, owner, id].map(encodeURIComponent).join('/');
	};
	return {
		async read(collection: string, id: string) {
			const permitted = plan.fields.filter(
				(f) =>
					f.collection === collection && granted('read', collection, f.field) && allowed(f.read)
			);
			if (!permitted.length) return null;
			const row = await db.read<Record<string, unknown>>(key(collection, id));
			if (!row) return null;
			const data: Record<string, unknown> = {};
			for (const f of permitted) {
				let value: unknown = row.payload;
				for (const part of f.field.split('.')) {
					if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) {
						value = undefined;
						break;
					}
					value = (value as Record<string, unknown>)[part];
				}
				if (value === null || ['boolean', 'number', 'string'].includes(typeof value))
					data[f.field] = value;
			}
			return { revision: row.revision, data };
		},
		async write(
			collection: string,
			id: string,
			revision: number | null,
			changes: Record<string, unknown>,
			unset: string[] = []
		) {
			const names = [...Object.keys(changes), ...unset];
			if (
				!names.length ||
				new Set(names).size !== names.length ||
				names.some(
					(k) =>
						!plan.fields.some(
							(f) =>
								f.collection === collection &&
								f.field === k &&
								granted('write', collection, k) &&
								allowed(f.write)
						)
				)
			)
				throw new RecordPermissionError('Field access denied');
			const record = key(collection, id);
			const row = revision === null ? null : await db.read<Record<string, unknown>>(record);
			if ((row?.revision ?? null) !== revision) return false;
			const payload = row?.payload ?? {};
			for (const name of names) {
				const parts = name.split('.');
				const last = parts.pop()!;
				let target = payload;
				for (const part of parts) {
					if (!Object.hasOwn(target, part)) target[part] = {};
					const child = target[part];
					if (!child || typeof child !== 'object' || Array.isArray(child))
						throw Error('Invalid field path');
					target = child as Record<string, unknown>;
				}
				if (unset.includes(name)) delete target[last];
				else
					target[last] = z
						.union([z.string(), z.boolean(), z.number(), z.null()])
						.parse(changes[name]);
			}
			return revision === null ? db.create(record, payload) : db.replace(record, revision, payload);
		}
	};
}

class RecordPermissionError extends Error {}
export class PendingDeliveryError extends Error {}

const edit = z.strictObject({
	revision: z.number().int().nonnegative().nullable(),
	changes: z.record(path, z.union([z.string().max(16384), z.number(), z.boolean(), z.null()])),
	unset: z.array(path).default([])
});
type VerifiedAccount = { actor: string; owner: string; roles?: readonly string[] };
export type RecordEndpoint = (
	request: Request,
	identity: VerifiedAccount
) => Promise<Response | null>;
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
			const result = await account.read(collection, id);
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
