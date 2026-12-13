// @harness-uid u_kw7hf3onif
import { z } from 'zod';

const targetPath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z][\w.-]*\.ts$/;
const callerPath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z+][\w.-]*\.(?:ts|svelte|js)$/;
const identifier = /^[a-zA-Z_$][\w$]*$/;
const sqlIdentifier = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const nonEmpty = z.string().refine((value) => value.trim().length > 0);
const parameter = z.object({
	name: nonEmpty.regex(identifier),
	type: z.enum(['string', 'number', 'boolean', 'null', 'unknown'])
});
const column = z.object({
	name: nonEmpty.regex(sqlIdentifier),
	sqlType: nonEmpty,
	tsType: z.enum(['string', 'number', 'boolean', 'unknown']),
	nullable: z.boolean().optional(),
	primaryKey: z.boolean().optional()
});
const operation = z.object({
	kind: z.enum(['query', 'write']),
	name: nonEmpty.regex(identifier),
	sql: nonEmpty.optional(),
	params: z.array(parameter).optional(),
	returnType: nonEmpty.refine((value) => value.trim() !== 'any').optional()
});
const schema = z.object({
	table: nonEmpty.regex(sqlIdentifier),
	columns: z
		.array(column)
		.min(1)
		.refine((items) => new Set(items.map((item) => item.name)).size === items.length),
	schemaSha256: z.string().regex(/^[a-f0-9]{64}$/),
	schemaSource: z.string().optional(),
	verified: z.literal(true)
});
const ownerScope = z.object({
	column: nonEmpty.regex(sqlIdentifier),
	parameter: nonEmpty.regex(identifier)
});
const dataModuleRequestBase = z.object({
	target: nonEmpty.regex(targetPath),
	operation,
	schema,
	ownerScope: ownerScope.optional(),
	caller: z.object({
		path: nonEmpty.regex(callerPath),
		symbol: nonEmpty.regex(/^[a-zA-Z_$][\w$.]*$/),
		kind: z.enum(['route', 'page', 'component', 'service', 'endpoint', 'command', 'action'])
	}),
	mock: z.boolean().optional()
});
function checkOwnerScope(value: z.infer<typeof dataModuleRequestBase>, ctx: z.RefinementCtx): void {
	if (value.target.startsWith('packages/hub/') && !value.ownerScope)
		ctx.addIssue({ code: 'custom', message: 'Hub data modules require an explicit owner scope' });
	if (
		value.ownerScope &&
		(!value.schema.columns.some((column) => column.name === value.ownerScope?.column) ||
			!(value.operation.params ?? []).some((param) => param.name === value.ownerScope?.parameter))
	)
		ctx.addIssue({
			code: 'custom',
			message: 'Owner scope must match a verified column and operation parameter'
		});
}
export const dataModuleRequestSchema = dataModuleRequestBase.superRefine(checkOwnerScope);
export const preparedDataModuleSchema = dataModuleRequestBase
	.extend({
		ok: z.literal(true),
		prompt: nonEmpty
	})
	.superRefine(checkOwnerScope);
