import ts from 'typescript';
import {
	bundleFilesSchema,
	invalidTargetApi,
	parsePreparedTargets,
	siblingPath
} from './factoryRunUiTargetApiGit';
import {
	checkGeneratedTargetApi,
	expectedPinnedApiHint,
	readFacts
} from './factoryRunUiTargetApiRead';
import { companionFileIssues, companionOwnerSveltePath } from './uiComponentCompanions';

export { isReplacedHubPageTarget } from './factoryRunUiTargetApiGit';
export { readReusedTargetApis, readUiTargetApis } from './factoryRunUiTargetApiRead';

/** Recompute the pinned declarations before rendering. Never trust model-supplied API claims. */
export function assertUiTargetApis(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown,
	allowedBundlePaths?: ReadonlySet<string>
) {
	try {
		const paths = parsePreparedTargets(prepared);
		const sveltePaths = new Set([...paths.keys(), ...(allowedBundlePaths ?? [])]);
		if (typeof planCommit !== 'string' || typeof code !== 'string') invalidTargetApi('missing planCommit or ui-part-code');
		const candidate = new Map<string, string>();
		const bundleTypes = new Map<string, ts.SourceFile>();
		for (const file of bundleFilesSchema.parse(JSON.parse(code)).files) {
			if (!paths.delete(file.path)) {
				if (allowedBundlePaths?.has(file.path) && !candidate.has(file.path)) {
					candidate.set(file.path, file.content);
					continue;
				}
				if (companionOwnerSveltePath(file.path, sveltePaths) && !candidate.has(file.path)) {
					const compIssues = companionFileIssues(file.path, file.content);
					if (compIssues.length) invalidTargetApi(compIssues[0]);
					candidate.set(file.path, file.content);
					if (file.path.endsWith('.types.ts')) {
						bundleTypes.set(
							file.path,
							ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
						);
					}
					continue;
				}
				invalidTargetApi(`unexpected file in ui-part-code: ${file.path}`);
			}
			candidate.set(file.path, file.content);
		}
		if (paths.size) invalidTargetApi(`missing target file(s) in ui-part-code: ${[...paths.keys()].join(', ')}`);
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
			if (!source) invalidTargetApi(`missing source for ${target.path}`);
			try {
				checkGeneratedTargetApi(root, target, source, resolve);
			} catch (err) {
				const sig = target.props.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join('; ');
				const hint =
					'declaration' in target && target.declaration
						? `preserve exact pinned declaration: ${target.declaration}`
						: `preserve exact $props: { ${sig} }`;
				const cause =
					err instanceof Error &&
					err.message &&
					err.message !== 'Cannot verify the declared target API against the pinned plan.'
						? `; ${err.message}`
						: '';
				invalidTargetApi(`${target.path}: ${hint}${cause}`);
			}
		}
		return facts;
	} catch (err) {
		const raw = err instanceof Error ? err.message : '';
		const detail = raw.replace(/^Cannot verify the declared target API against the pinned plan\.\s*/, '').trim();
		const msg = detail
			? `Generated target does not preserve its pinned component API (${detail.slice(0, 280)}).`
			: 'Generated target does not preserve its pinned component API.';
		throw Object.assign(new Error(msg), { code: 'PART_REVIEW_FAILED' });
	}
}

/** Shared check for code-part: returns exact per-file API mismatches using the same check as assertUiTargetApis. */
export function uiTargetApiIssues(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown,
	allowedBundlePaths?: ReadonlySet<string>
): string[] {
	if (typeof planCommit !== 'string' || typeof code !== 'string') return [];
	let parsedFiles: Map<string, string>;
	try {
		parsedFiles = new Map(bundleFilesSchema.parse(JSON.parse(code)).files.map((f) => [f.path, f.content]));
	} catch {
		return [];
	}
	try {
		assertUiTargetApis(root, planCommit, prepared, code, allowedBundlePaths);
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
					checkGeneratedTargetApi(root, fact, src, resolve);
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
