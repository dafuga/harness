import type { DatabasePlan, RecordDriver, Statement } from './recordEvents.types';
import { z } from 'zod';

export const identifier = z
	.string()
	.regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/)
	.refine((v) => v !== 'prototype' && !Object.hasOwn(Object.prototype, v));
export const path = z
	.string()
	.refine(
		(v) => v.split('.').length <= 10 && v.split('.').every((s) => identifier.safeParse(s).success)
	);
export const change = z.enum(['added', 'changed', 'deleted']);
const permission = z.union([
	z.enum(['owner', 'never']),
	z.string().regex(/^role\.[a-zA-Z][a-zA-Z0-9_]*$/)
]);
// Account resources adapt an existing backend without creating a second copy of the data.
export const resources = z.record(
	identifier,
	z
		.strictObject({
			roles: z.array(identifier).min(1),
			read: identifier,
			select: z.record(identifier, path),
			write: z.record(identifier, identifier).default({})
		})
		.refine(
			(r) => Object.keys(r.write).every((k) => Object.hasOwn(r.select, k)),
			'Unknown writable field'
		)
);
export type Resources = z.infer<typeof resources>;
export const model = z.strictObject({
	resources: resources.optional(),
	version: z.literal(1),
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

export const recordTable = 'spike_records';
export const queue = 'harness_record_events';
export function databaseSchema(raw: unknown, engine: RecordDriver['engine']) {
	return migration(databasePlan(raw), engine === 'postgresql').map((step) => step.sql);
}
function eventStatement(
	action: string,
	pg: boolean,
	row: string,
	{ collection, field, event, factory }: DatabasePlan['triggers'][number]
) {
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
	return `INSERT INTO ${queue}(id,record,collection,field,event,factory,prior,current_value)
 SELECT ${uuid},${row}.id,'${collection}','${field}','${event}','${factory}',${asText(prev)},${asText(next)}
 WHERE substr(${row}.id,1,${collection.length + 1})='${collection}/' AND ${when};`;
}
export function migration(plan: DatabasePlan, pg: boolean): Statement[] {
	const ddl = recordTables(pg);
	// Only validated identifiers and enum literals are interpolated. All record data stays in SQL.
	for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
		const name = 'harness_record_' + action.toLowerCase();
		ddl.push('DROP TRIGGER IF EXISTS ' + name + (pg ? ' ON ' + recordTable : ''));
		const row = action === 'DELETE' ? 'OLD' : 'NEW';
		const statements = [];
		for (const { collection, field, event, factory } of plan.triggers) {
			if (!appliesTo(action, event)) continue;
			statements.push(eventStatement(action, pg, row, { collection, field, event, factory }));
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

function appliesTo(action: string, event: string) {
	if (action === 'DELETE') return event === 'deleted';
	if (action === 'INSERT') return event === 'added';
	return true;
}

function recordTables(pg: boolean) {
	return [
		'CREATE TABLE IF NOT EXISTS harness_page_shares (workspace TEXT NOT NULL, owner_id TEXT NOT NULL, page_id TEXT NOT NULL, recipient TEXT NOT NULL, PRIMARY KEY (workspace, owner_id, page_id, recipient))',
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
}
