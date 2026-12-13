// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dataModuleRequestSchema, preparedDataModuleSchema } from './factoryRunDataModuleSchema';
import { assertDataModuleOutput } from './factoryRunDataModuleOutput';
import { validateParameterizedSql } from './factoryRunDataModuleValidation';
import { runArtifacts } from './factoryRunCommit';
import type * as Types from './factoryRunDataModule.types';

export { assertDataModuleOutput } from './factoryRunDataModuleOutput';
export { validateParameterizedSql } from './factoryRunDataModuleValidation';

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

function checkSafePath(root: string, relPath: string): void {
	if (lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink())
		fail('E_PATH_OUTSIDE', 'Data module root cannot be a symbolic link');
	let current = root;
	for (const segment of relPath.split('/')) {
		current = join(current, segment);
		if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
			fail('E_PATH_OUTSIDE', `Data module path cannot follow symbolic link: ${relPath}`);
	}
}

function verifySchemaSource(schema: Types.DataModuleSchema): void {
	if (schema.schemaSource === undefined) return;
	if (createHash('sha256').update(schema.schemaSource).digest('hex') !== schema.schemaSha256)
		fail('INVALID_DATA_MODULE_REQUEST', 'Verified schema digest mismatch');
	if (!new RegExp(`\\b${schema.table}\\b`, 'i').test(schema.schemaSource))
		fail('INVALID_DATA_MODULE_REQUEST', `Verified schema source does not define ${schema.table}`);
}

export function buildDataModulePrompt(prepared: Omit<Types.PreparedDataModule, 'prompt'>): string {
	const cols = prepared.schema.columns
		.map((c) => `${c.name}: ${c.tsType} (${c.sqlType}${c.nullable ? ', nullable' : ''})`)
		.join(', ');
	const params =
		(prepared.operation.params ?? []).map((p) => `${p.name}: ${p.type}`).join(', ') || 'none';
	return [
		`Generate direct-to-D1 TypeScript module at ${prepared.target} exporting ${prepared.operation.name} (${prepared.operation.kind}).`,
		`Verified schema (${prepared.schema.table}, sha256:${prepared.schema.schemaSha256}): ${cols}.`,
		`Actual caller: ${prepared.caller.symbol} (${prepared.caller.kind}) in ${prepared.caller.path}.`,
		`Parameters: ${params}.`,
		...(prepared.ownerScope
			? [
					`Export a function that accepts trusted ${prepared.ownerScope.parameter} from the verified session.`,
					`${prepared.ownerScope.column} must use only ${prepared.ownerScope.parameter} in every read and write.`
				]
			: []),
		'Use D1Database with db.prepare(...).bind(...) and ? placeholders only. No string interpolation, no intermediate model/ORM/adapter layer, and no host or provider calls.'
	].join(' ');
}

export function prepareDataModule(
	root: string,
	req: Record<string, unknown>
): Types.PreparedDataModule {
	const parsed = dataModuleRequestSchema.safeParse(req);
	if (!parsed.success) fail('INVALID_DATA_MODULE_REQUEST', 'Invalid data module request');
	const data: Types.DataModuleRequest = parsed.data;
	if (data.caller.path === data.target)
		fail('INVALID_DATA_MODULE_REQUEST', 'Caller path must differ from target module path');
	checkSafePath(root, data.target);
	checkSafePath(root, data.caller.path);
	verifySchemaSource(data.schema);
	if (data.operation.sql !== undefined)
		validateParameterizedSql(data.operation.sql, data.operation, data.schema, {
			ownerScope: data.ownerScope
		});
	const base = {
		ok: true as const,
		target: data.target,
		operation: data.operation,
		schema: data.schema,
		ownerScope: data.ownerScope,
		caller: data.caller
	};
	return { ...base, prompt: buildDataModulePrompt(base) };
}

export function dataModuleStepPrompt(
	_name: string,
	_stepId: string,
	prompt: string,
	facts: Record<string, unknown>
): string {
	const parsed = preparedDataModuleSchema.safeParse(
		facts['prepared-data-module'] ?? facts.dataModule
	);
	return parsed.success ? buildDataModulePrompt(parsed.data) : prompt;
}

export const mockDataModuleGuard = async (action: string): Promise<never> =>
	fail('E_HOST_CALL_IN_MOCK', `data-module:${action} tried to reach the host in MOCK`);

export function writeDataModule(
	root: string,
	outDir: string,
	req: Record<string, unknown>
): Types.WrittenDataModule {
	if (req.mock === true)
		fail('E_HOST_CALL_IN_MOCK', 'data-module:write tried to reach the host in MOCK');
	const prepared = preparedDataModuleSchema.safeParse(req.prepared);
	if (!prepared.success)
		fail('INVALID_DATA_MODULE_REQUEST', 'Missing prepared data module for write');
	const checked = assertDataModuleOutput(prepared.data, {
		path: prepared.data.target,
		content: req.content
	});
	const written = runArtifacts(root, resolve(outDir, 'files')).write(
		checked.path,
		String(req.content)
	);
	return { ok: true, path: written.path, target: checked.path, sha256: checked.sha256 };
}

export const DATA_MODULE_ACTIONS: Record<string, [string, string]> = {
	'data-module:prepare': ['data-module', 'prepare'],
	'data-module:check': ['data-module', 'check'],
	'data-module:write': ['data-module', 'write']
};
export const DATA_MODULE_HANDLERS: Record<string, Types.DataModuleActionHandler> = {
	'data-module:prepare': (root, req) => prepareDataModule(root, req),
	'data-module:check': (_root, req) => assertDataModuleOutput(req.prepared, req.output),
	'data-module:write': (root, req, outDir) => writeDataModule(root, outDir ?? root, req)
};

export function createDataModuleHooks(): Types.DataModuleIntegrationHooks {
	return {
		prepare: prepareDataModule,
		buildPrompt: buildDataModulePrompt,
		stepPrompt: dataModuleStepPrompt,
		checkOutput: assertDataModuleOutput,
		write: writeDataModule,
		mockGuard: mockDataModuleGuard,
		handlers: DATA_MODULE_HANDLERS
	};
}
