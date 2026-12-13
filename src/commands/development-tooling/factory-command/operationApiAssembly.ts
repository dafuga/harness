// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import { operationClientSource } from './operationClientSource';
import {
	findOperationSpec,
	OPERATION_MIGRATION_PATH,
	operationDataSource,
	operationMigrationSql,
	verifyOperationDataSpecs,
	type OperationSpec
} from './operationDataSource';
import {
	operationEndpointSource,
	operationHandlerPath,
	operationHandlerSource,
	operationModulePath,
	operationRoutePath,
	verifyOperationStep
} from './operationRouteSource';

const tsMarker = '// @harness-generated operation-api-v1';
const sqlMarker = '-- @harness-generated operation-api-v1';

export interface OperationApiAssembly {
	status: 'ready' | 'blocked';
	files: string[];
	reason?: string;
}

export function isOperationApiFactory(name: string): boolean {
	return findOperationSpec(name) !== undefined;
}

function markerFor(path: string): string {
	return path.endsWith('.sql') ? sqlMarker : tsMarker;
}

function assertGeneratedOrMissing(root: string, files: { path: string; content: string }[]): void {
	for (const file of files) {
		const current = resolve(root, file.path);
		if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(markerFor(file.path)))
			throw new ExpectedCliError(
				`Refusing to replace ungenerated Operation API source: ${file.path}`
			);
	}
}

async function writeGenerated(
	root: string,
	file: { path: string; content: string }
): Promise<string> {
	const current = resolve(root, file.path);
	const raw = `${markerFor(file.path)}\n${file.content.trim()}\n`;
	const source = file.path.endsWith('.sql')
		? raw
		: await format(raw, { ...((await resolveConfig(current)) ?? {}), filepath: current });
	mkdirSync(dirname(current), { recursive: true });
	writeFileSync(current, source);
	return file.path;
}

function assembledSources(root: string, spec: OperationSpec): { path: string; content: string }[] {
	return [
		{ path: OPERATION_MIGRATION_PATH, content: operationMigrationSql() },
		{ path: spec.dataPath, content: operationDataSource(spec) },
		{ path: operationHandlerPath(spec), content: operationHandlerSource(root, spec) },
		{ path: operationRoutePath(spec), content: operationEndpointSource(spec) },
		{ path: spec.clientPath, content: operationClientSource(root, spec) }
	];
}

/** Emit the shared 6-table D1 migration and one validated operation's D1 module, GET route, and client. */
export async function assembleOperationApi(
	root: string,
	name: string
): Promise<OperationApiAssembly> {
	const spec = findOperationSpec(name);
	if (!spec)
		return {
			status: 'blocked',
			files: [],
			reason: `Unsupported operation API factory: ${name}`
		};
	if (!existsSync(operationModulePath(root, spec)))
		return {
			status: 'blocked',
			files: [],
			reason: `Missing built operation step: ${spec.factory}.${spec.step}`
		};
	const invalid = verifyOperationStep(root, spec);
	if (invalid) return { status: 'blocked', files: [], reason: invalid };
	verifyOperationDataSpecs(root, spec);
	const sources = assembledSources(root, spec);
	assertGeneratedOrMissing(root, sources);
	const files = await Promise.all(sources.map((file) => writeGenerated(root, file)));
	return { status: 'ready', files };
}
