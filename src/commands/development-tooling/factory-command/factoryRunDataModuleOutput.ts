// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { z } from 'zod';
import { nonEmpty, preparedDataModuleSchema } from './factoryRunDataModuleSchema';
import { ownerBindPositions, validateParameterizedSql } from './factoryRunDataModuleValidation';
import type * as Types from './factoryRunDataModule.types';

const MODEL_LAYER =
	/\b(?:PersistenceAdapter|createD1Adapter|ActiveRecord|BaseModel|drizzle-orm|prisma|kysely|typeorm|sequelize)\b|['"][^'"]*\/models\//;
const HOST_ACCESS =
	/\b(?:node:[a-z_/]+|child_process|getBuiltinModule|Bun\.|Deno\.|globalThis|eval\s*\(|Function\s*\(|process\.env|fetch\s*\()/;
const SQL_KEYWORD = /\b(?:SELECT|INSERT|UPDATE|DELETE|WITH|DROP|ALTER|CREATE)\b/i;

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

function extractOutputFile(target: string, output: unknown): string {
	const parsed = typeof output === 'string' ? (JSON.parse(output) as unknown) : output;
	const single = z.strictObject({ path: nonEmpty, content: nonEmpty }).safeParse(parsed);
	if (single.success) {
		if (single.data.path !== target) fail('E_DATA_MODULE_OUTPUT', 'Unexpected output path');
		return single.data.content;
	}
	const bundle = z
		.strictObject({
			files: z.array(z.strictObject({ path: nonEmpty, content: nonEmpty })).length(1)
		})
		.safeParse(parsed);
	if (!bundle.success || bundle.data.files[0].path !== target)
		fail('E_DATA_MODULE_OUTPUT', 'Expected one output file matching target path');
	return bundle.data.files[0].content;
}

function bindCall(prepare: ts.CallExpression): ts.CallExpression | undefined {
	const access = prepare.parent;
	if (
		!ts.isPropertyAccessExpression(access) ||
		access.name.text !== 'bind' ||
		!ts.isCallExpression(access.parent)
	)
		return undefined;
	return access.parent;
}

function inspectPrepare(
	prepare: ts.CallExpression,
	prepared: Types.PreparedDataModule,
	source: ts.SourceFile
): string {
	const sql = prepare.arguments[0];
	if (!sql || (!ts.isStringLiteral(sql) && !ts.isNoSubstitutionTemplateLiteral(sql)))
		fail('E_UNSAFE_SQL', 'prepare() requires a static SQL literal');
	const bind = bindCall(prepare);
	const count = validateParameterizedSql(sql.text, prepared.operation, prepared.schema, {
		bindCount: bind?.arguments.length,
		ownerScope: prepared.ownerScope
	});
	if (count > 0 && !bind) fail('E_UNSAFE_SQL', 'Parameterized SQL must chain .bind(...)');
	if (prepared.ownerScope && bind)
		assertOwnerArgs(sql.text, prepared.ownerScope, bind.arguments, source);
	return sql.text.trim();
}

function assertOwnerArgs(
	sql: string,
	scope: Types.DataModuleOwnerScope,
	args: readonly ts.Expression[],
	source: ts.SourceFile
): void {
	for (const index of ownerBindPositions(sql, scope)) {
		if (args[index]?.getText(source) !== scope.parameter)
			fail(
				'E_UNSAFE_SQL',
				`D1 .bind() must bind the trusted ${scope.parameter} parameter at its SQL position`
			);
	}
}

function inspectSql(source: ts.SourceFile, prepared: Types.PreparedDataModule): string[] {
	const statements: string[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isTemplateExpression(node) && SQL_KEYWORD.test(node.getText(source)))
			fail('E_UNSAFE_SQL', 'SQL template interpolation is forbidden');
		if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
			if (node.expression.name.text === 'exec')
				fail('E_UNSAFE_SQL', 'Use prepare().bind() instead of db.exec()');
			if (node.expression.name.text === 'prepare')
				statements.push(inspectPrepare(node, prepared, source));
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return statements;
}

function declaresOwnerParameter(
	source: ts.SourceFile,
	operation: string,
	parameter: string
): boolean {
	return source.statements.some(
		(statement) =>
			ts.isFunctionDeclaration(statement) &&
			statement.name?.text === operation &&
			statement.parameters.some(
				(item) => ts.isIdentifier(item.name) && item.name.text === parameter
			)
	);
}

function validateCode(code: string, prepared: Types.PreparedDataModule): ts.SourceFile {
	if (MODEL_LAYER.test(code))
		fail('E_DATA_MODULE_OUTPUT', 'Intermediate model/ORM layers are forbidden');
	if (HOST_ACCESS.test(code)) fail('E_DATA_MODULE_OUTPUT', 'Host or provider access is forbidden');
	const source = ts.createSourceFile(
		prepared.target,
		code,
		ts.ScriptTarget.ES2022,
		true,
		ts.ScriptKind.TS
	);
	if (
		(source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics
			.length
	)
		fail('E_DATA_MODULE_OUTPUT', 'Generated data module has TypeScript syntax errors');
	if (
		!new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+${prepared.operation.name}\\b`).test(
			code
		) ||
		!/\bD1Database\b/.test(code)
	)
		fail('E_DATA_MODULE_OUTPUT', `Expected exported ${prepared.operation.name} using D1Database`);
	if (
		prepared.ownerScope &&
		!declaresOwnerParameter(source, prepared.operation.name, prepared.ownerScope.parameter)
	)
		fail(
			'E_DATA_MODULE_OUTPUT',
			'Owner-scoped functions must accept the trusted owner as a parameter'
		);
	return source;
}

export function assertDataModuleOutput(
	preparedInput: unknown,
	output: unknown
): Types.CheckedDataModuleOutput {
	const parsed = preparedDataModuleSchema.safeParse(preparedInput);
	if (!parsed.success) fail('INVALID_DATA_MODULE_REQUEST', 'Invalid prepared data module');
	const prepared = parsed.data;
	let code: string;
	try {
		code = extractOutputFile(prepared.target, output);
	} catch (error) {
		if ((error as { code?: string })?.code) throw error;
		fail('E_DATA_MODULE_OUTPUT', 'Invalid data module output payload');
	}
	const source = validateCode(code, prepared);
	const statements = inspectSql(source, prepared);
	if (!statements.length)
		fail('E_DATA_MODULE_OUTPUT', 'Expected at least one prepared D1 statement');
	return {
		ok: true,
		path: prepared.target,
		sha256: createHash('sha256').update(code).digest('hex'),
		operation: prepared.operation.name,
		kind: prepared.operation.kind,
		table: prepared.schema.table,
		caller: prepared.caller,
		statements
	};
}
