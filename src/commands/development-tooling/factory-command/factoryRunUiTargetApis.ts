import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import ts from 'typescript';
import { reminderFacts, sameReminderApi } from './factoryUiReminderApi';
import { reviewedProps } from './factoryUiReviewedProps';
import { uiInstance, uiProps } from './factoryUiProps';
import { companionFileIssues, companionOwnerSveltePath } from './uiComponentCompanions';

const target = z.object({
	part: z.string().min(1),
	path: z
		.string()
		.max(512)
		.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*(?:\.(?:svelte|types\.ts)|(?:\.[a-z0-9-]+)?\.css)$/i),
	target: z.string(),
	componentName: z.string(),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});
const rows = z.array(target).min(1).max(100);
const files = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1024 * 1024) }))
		.min(1)
		.max(100)
});
function invalid(detail?: string): never {
	const suffix = detail ? ` (${detail})` : '';
	throw Object.assign(
		new Error(`Cannot verify the declared target API against the pinned plan.${suffix}`),
		{ code: 'INVALID_BUILD_REQUEST' }
	);
}

function local(root: string, ...args: string[]) {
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
			maxBuffer: 1024 * 1024
		}
	);
}

export function isReplacedHubPageTarget(row: { path: string; content: string }): boolean {
	return (
		/^packages\/(?:reports|hub)\/src\/built\/pages\/Hub[A-Z]\w*Page\.svelte$/.test(row.path) &&
		row.content.includes('\nStates: ') &&
		row.content.includes(' -> ')
	);
}

function targets(prepared: unknown) {
	const list = rows.parse(prepared);
	const result = new Map<string, { componentName: string; replacedPage: boolean }>();
	const parts = new Set<string>();
	for (const row of list) {
		if (row.target !== row.path || basename(row.path, '.svelte') !== row.componentName) invalid();
		if (row.planSha256 !== list[0].planSha256 || parts.has(row.part)) invalid();
		parts.add(row.part);
		result.set(row.path, { componentName: row.componentName, replacedPage: isReplacedHubPageTarget(row) });
	}
	return result;
}

function entry(root: string, commit: string, path: string) {
	const data = local(root, 'ls-tree', '-z', commit, '--', path).toString();
	if (!data) return undefined;
	const tab = data.indexOf('\t');
	if (data.slice(tab + 1) !== path + '\0') invalid();
	return data.slice(0, tab);
}

function blobAt(root: string, commit: string, path: string) {
	const found = entry(root, commit, path);
	if (found) {
		const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(found)?.[1];
		return blob ?? invalid();
	}
	// A new leaf below a symlink, file or submodule is not a new source target.
	for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) {
		const ancestor = entry(root, commit, parent);
		if (ancestor && !ancestor.startsWith('040000 tree ')) invalid();
		if (ancestor) break;
	}
	return undefined;
}

function blobSource(root: string, commit: string, path: string) {
	const id = blobAt(root, commit, path);
	if (!id) return undefined;
	const data = local(root, 'cat-file', 'blob', id);
	const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
	const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	if (
		(file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length
	)
		invalid();
	return file;
}
const typePath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w.-]*\.ts$/;
function candidateName(joined: string, specifier: string) {
	if (specifier.endsWith('.ts')) return joined;
	if (/\.(?:m?js)$/.test(specifier)) return joined.replace(/\.(?:m?js)$/, '.ts');
	return joined + '.ts';
}
function siblingPath(specifier: string, fromPath: string) {
	const parts = fromPath.split('/').slice(0, -1);
	for (const segment of specifier.split('/')) {
		if (segment === '.' || segment === '') continue;
		if (segment === '..') {
			if (!parts.length) invalid();
			parts.pop();
		} else parts.push(segment);
	}
	const candidate = candidateName(parts.join('/'), specifier);
	return typePath.test(candidate) ? candidate : undefined;
}
/** Only relative sibling type modules under src read through the pinned blob reader. */
function typeResolver(root: string, commit: string) {
	const cache = new Map<string, ts.SourceFile | undefined>();
	const resolve = (specifier: string, fromPath: string) => {
		if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
		const key = fromPath + '\0' + specifier;
		if (cache.has(key)) return cache.get(key);
		const path = siblingPath(specifier, fromPath);
		const found = path ? blobSource(root, commit, path) : undefined;
		cache.set(key, found);
		return found;
	};
	return resolve;
}
function extractPinnedHeader(source: string): string | undefined {
	const file = uiInstance(source);
	if (!file) return undefined;
	const lines: string[] = [];
	for (const stmt of file.statements) {
		if (ts.isImportDeclaration(stmt) && stmt.importClause?.isTypeOnly) {
			lines.push(stmt.getText(file).replace(/\s+/g, ' ').trim());
		} else if (
			ts.isVariableStatement(stmt) &&
			stmt.declarationList.declarations.some((d) => d.initializer?.getText(file) === '$props()')
		) {
			lines.push(stmt.getText(file).replace(/\s+/g, ' ').trim());
		}
	}
	const joined = lines.join(' ');
	return joined && joined.length <= 1200 ? joined : undefined;
}
function extractDestructuredProps(source: string) {
	const file = uiInstance(source);
	if (!file) return undefined;
	for (const stmt of file.statements) {
		if (!ts.isVariableStatement(stmt)) continue;
		for (const d of stmt.declarationList.declarations) {
			if (d.initializer?.getText(file) !== '$props()' || !ts.isObjectBindingPattern(d.name)) continue;
			const out: Array<{ name: string; type: string; optional: boolean }> = [];
			for (const el of d.name.elements) {
				if (el.dotDotDotToken || !ts.isIdentifier(el.name)) return undefined;
				out.push({ name: el.name.text, type: 'unknown', optional: Boolean(el.initializer) });
			}
			return out;
		}
	}
	return undefined;
}
function readFacts(
	root: string,
	planCommit: string,
	prepared: unknown,
	allowMissingSiblingTypes = false
) {
	const paths = targets(prepared);
	if (typeof planCommit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(planCommit))
		invalid('invalid planCommit');
	const head = local(root, 'rev-parse', '--verify', planCommit + '^{commit}')
		.toString()
		.trim();
	if (head !== planCommit) invalid(`unverified commit ${planCommit}`);
	const resolve = typeResolver(root, planCommit);
	const facts = [];
	for (const [path, info] of paths) {
		if (info.replacedPage) continue;
		const blob = blobAt(root, planCommit, path);
		if (!blob) continue;
		const source = local(root, 'cat-file', 'blob', blob);
		const text = new TextDecoder('utf-8', { fatal: true }).decode(source);
		const load = (file: string) => blobSource(root, planCommit, file) ?? invalid(`missing type file ${file}`);
		const reminder = reminderFacts(path, text, load);
		if (reminder) {
			facts.push({ path, componentName: info.componentName, blob, ...reminder });
			continue;
		}
		let props: ReturnType<typeof uiProps>;
		try {
			props = uiProps(text, false, resolve, path);
		} catch (err) {
			const fallback = allowMissingSiblingTypes ? extractDestructuredProps(text) : undefined;
			if (!fallback) {
				const reason = err instanceof Error ? err.message : 'unsupported prop contract';
				invalid(`${path}: ${reason}`);
			}
			props = fallback;
		}
		const declaration = extractPinnedHeader(text);
		facts.push({ path, componentName: info.componentName, blob, props, ...(declaration ? { declaration } : {}) });
	}
	if (JSON.stringify(facts).length > 65536) invalid('target API facts exceed 64KB');
	return { facts, resolve };
}
/** prepared must be the verified target:prepare output, never command or model input. */
export function readUiTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		return readFacts(root, planCommit, prepared, false).facts;
	} catch (err) {
		if (err instanceof Error && (err as { code?: string }).code === 'INVALID_BUILD_REQUEST') throw err;
		return invalid(err instanceof Error ? err.message : undefined);
	}
}
/** Read-only catalog context for reused components (falls back to destructured $props names if sibling .types.ts was not committed). */
export function readReusedTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		return readFacts(root, planCommit, prepared, true).facts;
	} catch (err) {
		if (err instanceof Error && (err as { code?: string }).code === 'INVALID_BUILD_REQUEST') throw err;
		return invalid(err instanceof Error ? err.message : undefined);
	}
}

function compatible(original: ReturnType<typeof uiProps>, candidate: ReturnType<typeof uiProps>) {
	const next = new Map(candidate.map((prop) => [prop.name, prop]));
	for (const prior of original) {
		const found = next.get(prior.name);
		if (found?.type !== prior.type || found.optional !== prior.optional) return false;
		next.delete(prior.name);
	}
	return [...next.values()].every((prop) => prop.optional);
}
function checkGenerated(
	root: string,
	target: ReturnType<typeof readUiTargetApis>[number],
	source: string,
	resolve: ReturnType<typeof typeResolver>
) {
	const prior = () => uiInstance(local(root, 'cat-file', 'blob', target.blob).toString());
	if (sameReminderApi(target.path, prior, source)) return;
	const reviewed = reviewedProps(target.path, source, target.blob);
	if (reviewed && reviewed.length !== target.props.length) invalid();
	const fields = reviewed ?? uiProps(source, true, resolve, target.path);
	if (!compatible(target.props, fields)) invalid();
}
/** Recompute the pinned declarations before rendering. Never trust model-supplied API claims. */
export function assertUiTargetApis(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown
) {
	try {
		const paths = targets(prepared);
		const sveltePaths = new Set(paths.keys());
		if (typeof planCommit !== 'string' || typeof code !== 'string') invalid('missing planCommit or ui-part-code');
		const candidate = new Map<string, string>();
		const bundleTypes = new Map<string, ts.SourceFile>();
		for (const file of files.parse(JSON.parse(code)).files) {
			if (!paths.delete(file.path)) {
				if (companionOwnerSveltePath(file.path, sveltePaths) && !candidate.has(file.path)) {
					const compIssues = companionFileIssues(file.path, file.content);
					if (compIssues.length) invalid(compIssues[0]);
					candidate.set(file.path, file.content);
					if (file.path.endsWith('.types.ts')) {
						bundleTypes.set(
							file.path,
							ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
						);
					}
					continue;
				}
				invalid(`unexpected file in ui-part-code: ${file.path}`);
			}
			candidate.set(file.path, file.content);
		}
		if (paths.size) invalid(`missing target file(s) in ui-part-code: ${[...paths.keys()].join(', ')}`);
		const { facts, resolve: gitResolve } = readFacts(root, planCommit, prepared);
		const resolve = (specifier: string, fromPath: string) => {
			if (bundleTypes.size > 0 && (specifier.startsWith('./') || specifier.startsWith('../'))) {
				const resolvedPath = siblingPath(specifier, fromPath);
				if (resolvedPath && bundleTypes.has(resolvedPath)) return bundleTypes.get(resolvedPath);
			}
			return gitResolve(specifier, fromPath);
		};
		for (const target of facts) {
			const source = candidate.get(target.path);
			if (!source) invalid(`missing source for ${target.path}`);
			try {
				checkGenerated(root, target, source, resolve);
			} catch (err) {
				const sig = target.props.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join('; ');
				const hint =
					'declaration' in target && target.declaration
						? `preserve exact pinned declaration: ${target.declaration}`
						: `preserve exact $props: { ${sig} }`;
				const cause = err instanceof Error && err.message && err.message !== 'Cannot verify the declared target API against the pinned plan.' ? `; ${err.message}` : '';
				invalid(`${target.path}: ${hint}${cause}`);
			}
		}
		return facts;
	} catch (err) {
		const raw = err instanceof Error ? err.message : '';
		const detail = raw.replace(/^Cannot verify the declared target API against the pinned plan\.\s*/, '').trim();
		const msg = detail
			? `Generated target does not preserve its pinned component API (${detail.slice(0, 280)}).`
			: 'Generated target does not preserve its pinned component API.';
		throw Object.assign(new Error(msg), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}

function expectedPinnedApiHint(fact: {
	props: Array<{ name: string; optional?: boolean; type: string }>;
	declaration?: string;
}): string {
	const sig = fact.props.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join('; ');
	return fact.declaration
		? `expected exact declaration: ${fact.declaration}`
		: `expected exact $props declaration: let { ${fact.props.map((p) => p.name).join(', ')} }: { ${sig} } = $props();`;
}

/** Shared check for code-part: returns exact per-file API mismatches using the same check as assertUiTargetApis. */
export function uiTargetApiIssues(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown
): string[] {
	if (typeof planCommit !== 'string' || typeof code !== 'string') return [];
	let parsedFiles: Map<string, string>;
	try {
		parsedFiles = new Map(files.parse(JSON.parse(code)).files.map((f) => [f.path, f.content]));
	} catch {
		// Unparseable JSON bundle is reported by JSON bundle validation; never add a spurious pinned-API error.
		return [];
	}
	try {
		assertUiTargetApis(root, planCommit, prepared, code);
		return [];
	} catch {
		try {
			const { facts, resolve } = readFacts(root, planCommit, prepared);
			const issues: string[] = [];
			for (const fact of facts) {
				const src = parsedFiles.get(fact.path);
				if (!src) {
					issues.push(`${fact.path} — Missing target file in bundle (${expectedPinnedApiHint(fact)})`);
					continue;
				}
				try {
					checkGenerated(root, fact, src, resolve);
				} catch {
					issues.push(
						`${fact.path} — Generated target does not preserve its pinned component API (${expectedPinnedApiHint(fact)})`
					);
				}
			}
			return issues.length
				? issues
				: facts.map(
						(fact) =>
							`${fact.path} — Generated target does not preserve its pinned component API (${expectedPinnedApiHint(fact)})`
					);
		} catch (err) {
			const detail = err instanceof Error ? err.message : '';
			return [
				detail
					? `Generated target does not preserve its pinned component API (${detail.slice(0, 280)}).`
					: 'Generated target does not preserve its pinned component API.'
			];
		}
	}
}
