import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { hubRealTypesFail } from './factoryHubRealType';
import { collectPosts, walk, type HubRealCtx } from './factoryHubRealCalls';
import type {
	HubEndpointProjection,
	HubRealTypesOptions,
	HubRealTypesProjection
} from './factoryHubRealTypes.types';

const ENTRY_FILES = [
	'packages/hub/src/components/projects-sessions/hubHomeClient.ts',
	'packages/hub/src/components/projects-sessions/hubHomeReads.ts',
	'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
	'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
	'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts',
	'packages/hub/src/routes/browserProjects.ts',
	'packages/hub/src/routes/tracker-overview/overviewClient.ts'
];
const OPTIONAL_ENTRY_FILES = [
 ...['needsYou','plans','agents','reminders','vaultRequests','scheduled','feedback','devices','computers','quota','overviewStatus','chiefMessages'].map(name=>'packages/hub/src/components/projects-sessions/'+name+'Client.ts'),
	'packages/hub/src/components/projects-sessions/tasksClient.ts',
	'packages/hub/src/components/projects-sessions/operationClient.ts',
	'packages/hub/src/utils/accounts-access/browserAuth.ts'
];

function fail(reason: string): never {
	return hubRealTypesFail(reason);
}

function rel(root: string, abs: string): string {
	return abs
		.slice(root.length + 1)
		.split('\\')
		.join('/');
}

function programFor(root: string, entries: string[]): ts.Program {
	const opts: ts.CompilerOptions = {
		target: ts.ScriptTarget.ES2022,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		strict: true,
		skipLibCheck: true,
		esModuleInterop: true,
		allowSyntheticDefaultImports: true,
		resolveJsonModule: true,
		noEmit: true,
		types: [],
		baseUrl: root,
		paths: {
			'$reports/*': ['./packages/reports/src/*'],
			'$desktop/*': ['./packages/desktop/src/*'],
			'$shared/*': ['./packages/reports/src/components/*']
		}
	};
	return ts.createProgram(
		entries.map((f) => join(root, f)),
		opts
	);
}

function checkDiagnostics(root: string, entries: string[], program: ts.Program): void {
	const entrySet = new Set(entries.map((f) => join(root, f)));
	const bad = ts
		.getPreEmitDiagnostics(program)
		.filter((d) => d.file && entrySet.has(resolve(d.file.fileName)));
	if (!bad.length) return;
	const lines = bad.slice(0, 5).map((d) => {
		const at = d.file && d.start != null ? d.file.getLineAndCharacterOfPosition(d.start) : null;
		const where =
			rel(root, d.file?.fileName ?? '') + (at ? `:${at.line + 1}:${at.character + 1}` : '');
		return `${where} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
	});
	fail(`checker diagnostics in Hub client entries: ${lines.join('; ')}`);
}

function merge(found: HubEndpointProjection[]): HubEndpointProjection[] {
	const map = new Map<string, HubEndpointProjection>();
	for (const hit of found) {
		const key = `${hit.method} ${hit.path}`;
		const prev = map.get(key);
		if (!prev) {
			map.set(key, { ...hit, sourceFiles: [(hit as unknown as { where: string }).where] });
			continue;
		}
		if (
			JSON.stringify({ r: prev.request, q: prev.query, s: prev.response }) !==
			JSON.stringify({ r: hit.request, q: hit.query, s: hit.response })
		)
			fail(`conflicting projections for ${key}`);
		const where = (hit as unknown as { where: string }).where;
		prev.sourceFiles = [...new Set([...prev.sourceFiles, where])].sort();
	}
	return [...map.values()]
		.map(({ path, method, sourceFiles, request, query, response }) => ({
			path,
			method,
			sourceFiles,
			request,
			query,
			response
		}))
		.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

/**
 * Project the real signed-in Hub client/API contract at command time via the TS checker.
 * Paths, request, query and response types come from checker-resolved client call sites
 * in the seed Hub client files. Unresolved shapes throw HUB_REAL_TYPES_UNRESOLVED.
 */
export function projectHubRealTypes(
	root: string,
	opts: HubRealTypesOptions = {}
): HubRealTypesProjection {
	const abs = resolve(root);
	const entries = opts.entryFiles ?? [
		...ENTRY_FILES,
		...OPTIONAL_ENTRY_FILES.filter((file) => existsSync(join(abs, file)))
	];
	for (const entry of entries) {
		if (entry.startsWith('/') || entry.split('/').includes('..')) fail(`unsafe Hub entry ${entry}`);
		if (!existsSync(join(abs, entry))) fail(`missing Hub entry ${entry}`);
	}
	const program = programFor(abs, entries);
	const ctx: HubRealCtx = {
		root: abs,
		checker: program.getTypeChecker(),
		program,
		posts: new Map()
	};
	checkDiagnostics(abs, entries, program);
	const found: HubEndpointProjection[] = [];
	for (const entry of entries) {
		const sf = program.getSourceFile(join(abs, entry));
		if (!sf) fail(`missing Hub entry ${entry}`);
		collectPosts(ctx, sf);
		walk(ctx, sf, found);
	}
	const endpoints = merge(found);
	if (!endpoints.length) fail('no Hub client endpoints proved');
	return { version: 1, root, endpoints, unresolved: [] };
}
