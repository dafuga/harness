// @harness-uid u_kw7hf3onif
import type * as Types from './factoryRunDataModule.types';

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

function plainSql(sql: string): string {
	return sql
		.replace(/--[^\n]*/g, ' ')
		.replace(/\/\*[\s\S]*?\*\//g, ' ')
		.trim();
}

function verbOf(sql: string): string {
	return /^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|REPLACE)\b/i.exec(sql)?.[1]?.toUpperCase() ?? '';
}

function checkVerb(sql: string, kind: Types.DataModuleOperationKind): void {
	const verb = verbOf(sql);
	if (!verb) fail('E_UNSAFE_SQL', 'Expected SELECT, WITH, INSERT, UPDATE, or DELETE SQL');
	switch (kind) {
		case 'query':
			if (!['SELECT', 'WITH'].includes(verb) || /\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql))
				fail('E_UNSAFE_SQL', 'Query operations only permit SELECT/WITH statements');
			return;
		case 'write':
			if (['SELECT', 'WITH'].includes(verb))
				fail('E_UNSAFE_SQL', 'Write operations require INSERT, UPDATE, or DELETE');
			if (['UPDATE', 'DELETE'].includes(verb) && !/\bWHERE\b/i.test(sql))
				fail('E_UNSAFE_SQL', 'UPDATE and DELETE writes require a scoped WHERE clause');
	}
}

function insertOwnerBind(sql: string, column: string): number {
	const insert =
		/\b(?:INSERT(?:\s+OR\s+\w+)?|REPLACE)\s+INTO\s+[\w"]+\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i.exec(
			sql
		);
	if (!insert) fail('E_UNSAFE_SQL', 'Owner-scoped inserts require explicit columns and values');
	const columns = insert[1]
		.split(',')
		.map((value) => value.trim().replace(/["`]/g, '').toLowerCase());
	const index = columns.indexOf(column.toLowerCase());
	const values = insert[2].split(',').map((value) => value.trim());
	if (index < 0 || values[index] !== '?') fail('E_UNSAFE_SQL', 'Insert must bind its owner column');
	return values.slice(0, index + 1).filter((value) => value === '?').length - 1;
}

function whereOwnerBind(sql: string, column: string): number {
	const whereIndex = sql.search(/\bWHERE\b/i);
	const where = whereIndex < 0 ? '' : sql.slice(whereIndex);
	const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const marker = new RegExp(`(?:[\\w"]+\\.)?["\\x60]?${escaped}["\\x60]?\\s*=\\s*\\?`, 'i').exec(
		where
	);
	if (!marker) fail('E_UNSAFE_SQL', `Statement must filter by ${column} = ?`);
	return (sql.slice(0, whereIndex + marker.index).match(/\?/g) ?? []).length;
}

export function ownerBindPositions(sql: string, scope: Types.DataModuleOwnerScope): number[] {
	const clean = plainSql(sql);
	if (/\bOR\b/i.test(clean)) fail('E_UNSAFE_SQL', 'Owner-scoped statements cannot use OR');
	return ['INSERT', 'REPLACE'].includes(verbOf(clean))
		? [insertOwnerBind(clean, scope.column)]
		: [whereOwnerBind(clean, scope.column)];
}

function checkOwnerParams(
	sql: string,
	operation: Pick<Types.DataModuleOperation, 'params'>,
	scope: Types.DataModuleOwnerScope
): void {
	const position = ownerBindPositions(sql, scope)[0];
	if (operation.params?.[position]?.name !== scope.parameter)
		fail(
			'E_UNSAFE_SQL',
			`The ${scope.column} placeholder must use the ${scope.parameter} parameter`
		);
}

function checkSafeStructure(clean: string, table: string): void {
	if (!clean || /\$\{/.test(clean)) fail('E_UNSAFE_SQL', 'SQL must be static and non-empty');
	if (/;\s*\S/.test(clean) || /\b(?:PRAGMA|ATTACH|DETACH|VACUUM|DROP|ALTER|CREATE)\b/i.test(clean))
		fail('E_UNSAFE_SQL', 'SQL contains disallowed statements or stacked queries');
	if (!new RegExp(`\\b(?:FROM|INTO|UPDATE)\\s+${table}\\b`, 'i').test(clean))
		fail('E_UNSAFE_SQL', `SQL must target verified table ${table}`);
}

function checkBindCount(clean: string, expected?: number): number {
	const count = (clean.match(/\?/g) ?? []).length;
	if (expected !== undefined && count !== expected)
		fail('E_UNSAFE_SQL', `Expected ${expected} SQL parameter(s) but found ${count}`);
	return count;
}

export function validateParameterizedSql(
	sql: string,
	operation: Pick<Types.DataModuleOperation, 'kind' | 'params'>,
	schema: Pick<Types.DataModuleSchema, 'table'>,
	options: Types.SqlValidationOptions = {}
): number {
	const clean = plainSql(sql);
	checkSafeStructure(clean, schema.table);
	checkVerb(clean, operation.kind);
	const expected = options.bindCount ?? operation.params?.length;
	const count = checkBindCount(clean, expected);
	if (options.ownerScope) checkOwnerParams(clean, operation, options.ownerScope);
	return count;
}
