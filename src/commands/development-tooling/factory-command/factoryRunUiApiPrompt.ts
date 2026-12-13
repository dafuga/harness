// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { z } from 'zod';
import {
	formatReusedComponentSection,
	formatTargetSection,
	type MethodPath,
	type WiringBinding
} from './factoryRunUiApiPromptFormat';
import {
	isReplacedHubPageTarget,
	readReusedTargetApis,
	readUiTargetApis
} from './factoryRunUiTargetApis';

const commitSchema = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const planPathSchema = z.string().regex(/^(?!.*(?:^|\/)\.{1,2}\/)(?:[^/\\\0]+\/)*plan\.json$/);
const wiringPathSchema = z.string().regex(/^(?:[\w-]+\/)*ui-wiring\.json$/);
const targetSchema = z.object({
	part: z.string().min(1),
	path: z
		.string()
		.max(512)
		.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/),
	target: z.string(),
	componentName: z.string(),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});
const preparedSchema = z.array(targetSchema).min(1).max(100);
const routeFileRe =
	/^(?:(?:packages\/[\w-]+\/)?src\/routes\/api|app\/api)\/(?:[\w[\].-]+\/)*(?:\+server|route)\.(?:ts|js)$/;
const httpMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

function invalid(message = 'Cannot build pinned UI API prompt from plan commit.'): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

function git(root: string, ...args: string[]): Buffer {
	try {
		return execFileSync(
			'git',
			['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
			{
				cwd: root,
				env: {
					PATH: process.env.PATH,
					GIT_NO_LAZY_FETCH: '1',
					GIT_ALLOW_PROTOCOL: '',
					GIT_CONFIG_NOSYSTEM: '1',
					GIT_CONFIG_GLOBAL: '/dev/null'
				},
				stdio: ['ignore', 'pipe', 'pipe'],
				timeout: 5000,
				maxBuffer: 4 * 1024 * 1024
			}
		);
	} catch {
		return invalid();
	}
}

function readPinnedBlob(root: string, commit: string, path: string): string {
	const tree = git(root, 'ls-tree', '-z', commit, '--', path).toString();
	const tab = tree.indexOf('\t');
	if (tab < 0 || tree.slice(tab + 1) !== path + '\0') invalid();
	const oid = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(tree.slice(0, tab))?.[1];
	if (!oid) invalid();
	return new TextDecoder('utf-8', { fatal: true }).decode(git(root, 'cat-file', 'blob', oid));
}

function readPlanMeta(
	root: string,
	commit: string,
	input: Record<string, unknown>,
	planSha256: string
): { planName?: string; bindings: WiringBinding[] } {
	const path = planPathSchema.safeParse(input.planPath);
	if (!path.success) invalid();
	const raw = readPinnedBlob(root, commit, path.data);
	if (createHash('sha256').update(raw).digest('hex') !== planSha256) invalid();
	if (input.planSha256 !== undefined && input.planSha256 !== planSha256) invalid();
	const parsed = JSON.parse(raw) as Record<string, unknown>;
	if (input.approvedPlan !== undefined && !isDeepStrictEqual(parsed, input.approvedPlan)) {
		invalid();
	}
	const uiWiring = parsed.uiWiring as { bindings?: WiringBinding[] } | undefined;
	return {
		planName: typeof parsed.name === 'string' ? parsed.name : undefined,
		bindings: Array.isArray(uiWiring?.bindings) ? uiWiring.bindings : []
	};
}

function readWiringFile(root: string, commit: string, wiringPath: unknown): WiringBinding[] {
	const wPath = wiringPathSchema.safeParse(wiringPath);
	if (!wPath.success) invalid();
	const parsed = JSON.parse(readPinnedBlob(root, commit, wPath.data)) as {
		bindings?: WiringBinding[];
	};
	return Array.isArray(parsed.bindings) ? parsed.bindings : [];
}

function readPinnedPlan(
	root: string,
	commit: string,
	input: Record<string, unknown>,
	planSha256: string
): { planName?: string; bindings: WiringBinding[] } {
	const base =
		input.planPath !== undefined ? readPlanMeta(root, commit, input, planSha256) : { bindings: [] };
	if (input.wiringPath === undefined) return base;
	return { ...base, bindings: readWiringFile(root, commit, input.wiringPath) };
}

function isExportedStatement(stmt: ts.Statement): boolean {
	return Boolean(
		ts.canHaveModifiers(stmt) && stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
	);
}

function collectExportedMethods(stmt: ts.Statement, found: Set<string>): void {
	if (!isExportedStatement(stmt)) return;
	if (ts.isFunctionDeclaration(stmt) && stmt.name && httpMethods.has(stmt.name.text)) {
		found.add(stmt.name.text);
		return;
	}
	if (!ts.isVariableStatement(stmt)) return;
	for (const d of stmt.declarationList.declarations) {
		if (ts.isIdentifier(d.name) && httpMethods.has(d.name.text)) found.add(d.name.text);
	}
}

function exportedMethods(source: string): string[] {
	const file = ts.createSourceFile('route.ts', source, ts.ScriptTarget.Latest, true);
	const found = new Set<string>();
	for (const stmt of file.statements) collectExportedMethods(stmt, found);
	return found.size ? [...found] : ['GET'];
}

function apiPathFromRoute(filePath: string): string {
	const withoutFile = filePath.replace(/\/(?:\+server|route)\.(?:ts|js)$/, '');
	const rel = withoutFile.replace(/^(?:(?:packages\/[\w-]+\/)?src\/routes\/api|app\/api)/, '');
	return '/api' + (rel || '');
}

function readPinnedEndpoints(root: string, commit: string): MethodPath[] {
	const raw = git(
		root,
		'ls-tree',
		'-rtz',
		commit,
		'--',
		'src/routes/api',
		'app/api',
		'packages'
	).toString();
	const entries = new Map<string, string>();
	for (const line of raw.split('\0')) {
		const tab = line.indexOf('\t');
		if (tab >= 0) entries.set(line.slice(tab + 1), line.slice(0, tab));
	}
	const out: MethodPath[] = [];
	for (const [path, meta] of entries) {
		if (!routeFileRe.test(path)) continue;
		const oid = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(meta)?.[1];
		if (!oid) invalid();
		const src = new TextDecoder('utf-8', { fatal: true }).decode(
			git(root, 'cat-file', 'blob', oid)
		);
		const apiPath = apiPathFromRoute(path);
		for (const method of exportedMethods(src)) out.push({ method, path: apiPath });
	}
	return out;
}

function isReplacedPageTarget(
	row: { path: string; componentName: string; content: string },
	planName: string | undefined,
	bindings: WiringBinding[]
): boolean {
	if (isReplacedHubPageTarget(row)) return true;
	return Boolean(
		planName &&
			row.componentName === planName &&
			/\/pages\/[^/]+\.svelte$/.test(row.path) &&
			bindings.some((b) => b.component === row.path && Boolean(b.prop))
	);
}

const reusedSchema = z.array(
	z.object({
		part: z.string().min(1),
		path: targetSchema.shape.path,
		componentName: z.string().min(1),
		commit: commitSchema
	})
);

/** Build the code-part API prompt from the pinned Git plan commit only. */
export function pinnedApiPrompt(root: string, input: Record<string, unknown>): string {
	if (typeof root !== 'string' || !root.trim()) invalid();
	const commit = commitSchema.safeParse(input?.planCommit);
	const prepared = preparedSchema.safeParse(input?.['prepared-targets']);
	if (!commit.success || !prepared.success) invalid();
	const { planName, bindings } = readPinnedPlan(
		root,
		commit.data,
		input,
		prepared.data[0].planSha256
	);
	const catalogRows = prepared.data.filter((row) => !isReplacedPageTarget(row, planName, bindings));
	const apis = catalogRows.length ? readUiTargetApis(root, commit.data, catalogRows) : [];
	const apiByPath = new Map(apis.map((api) => [api.path, api]));
	const pinnedEndpoints = readPinnedEndpoints(root, commit.data);
	const sections = prepared.data.map((row) =>
		formatTargetSection(row, apiByPath.get(row.path), {
			planName,
			bindings,
			pinnedEndpoints,
			commit: commit.data
		})
	);
	const reusedParsed = reusedSchema.safeParse(input?.reusedComponents);
	if (reusedParsed.success && reusedParsed.data.length) {
		const synthetic = reusedParsed.data.map((r) => ({
			part: r.part,
			path: r.path,
			target: r.path,
			componentName: r.componentName,
			content: r.part,
			sharedDependencies: [] as string[],
			planSha256: prepared.data[0].planSha256
		}));
		const reusedApis = readReusedTargetApis(root, commit.data, synthetic);
		const reusedApiByPath = new Map(reusedApis.map((api) => [api.path, api]));
		for (const row of reusedParsed.data) {
			sections.push(formatReusedComponentSection(row, reusedApiByPath.get(row.path), row.commit));
		}
	}
	return sections.join('\n\n');
}
