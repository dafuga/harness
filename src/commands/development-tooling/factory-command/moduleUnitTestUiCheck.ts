import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { AST } from 'svelte/compiler';
import { z } from 'zod';
import { readUiTargetApis } from './factoryRunUiTargetApis';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { companionFileIssues, companionOwnerSveltePath } from './uiComponentCompanions';
import { resolveLockedBundleSeeds, type AcceptedCatalogSeed } from './uiWiringBundleMerge';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const componentPath = z
	.string()
	.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w+()[\]-]+\/)*[\w+.-]+\.(?:svelte|css|types\.ts)$/);

const preparedRow = z.object({
	part: z.string().min(1),
	path: componentPath,
	target: componentPath,
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	componentName: z.string().min(1),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});

const uiBundle = z
	.object({
		files: z.array(z.object({ path: componentPath, content: z.string().min(1) }).strict()).min(1)
	})
	.strict();

function partPaths(inputs: Record<string, unknown>) {
	const prepared = z.array(preparedRow).min(1).parse(inputs['prepared-targets']);
	const judge = z
		.array(preparedRow.extend({ status: z.literal('pending-review') }))
		.parse(inputs['judge-rows']);
	const planSha256 = prepared[0].planSha256;
	if (inputs.planSha256 !== undefined && inputs.planSha256 !== planSha256)
		throw Error('Plan SHA mismatch between inputs.planSha256 and prepared-targets');
	const expected = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	if (!isDeepStrictEqual(judge, expected)) throw Error('Judge rows do not match prepared targets');
	const paths = new Map<string, string>();
	for (const row of prepared) {
		if (
			row.target !== row.path ||
			row.planSha256 !== planSha256 ||
			!row.part.trim() ||
			paths.has(row.part)
		)
			throw Error(`Invalid prepared part "${row.part}" for ${row.path}`);
		paths.set(row.part, row.path);
	}
	return { paths, planSha256 };
}

function collectDataParts(node: unknown, found: Array<{ part: string | undefined }>) {
	if (!node || typeof node !== 'object') return;
	if (isRecord(node) && node.type === 'RegularElement') {
		const attrs = node.attributes as AST.RegularElement['attributes'];
		for (const attr of attrs) {
			if (attr.type !== 'Attribute' || attr.name !== 'data-part') continue;
			const value = attr.value;
			const literal =
				Array.isArray(value) && value.length === 1 && value[0].type === 'Text'
					? value[0].data
					: undefined;
			found.push({ part: literal });
		}
	}
	for (const [key, child] of Object.entries(node)) {
		if (!['parent', 'metadata', 'expression', 'attributes', 'loc'].includes(key))
			collectDataParts(child, found);
	}
}

function formatCompileError(path: string, error: unknown): string {
	const err = error as {
		message?: string;
		code?: string;
		start?: { line?: number; column?: number };
	};
	const line = typeof err?.start?.line === 'number' ? err.start.line : undefined;
	const col = typeof err?.start?.column === 'number' ? err.start.column : undefined;
	const loc = line !== undefined ? ` line ${line}${col !== undefined ? `:${col}` : ''}` : '';
	const detail = typeof err?.message === 'string' && err.message.trim() ? err.message.trim() : String(error);
	return `${path}: Svelte compile error${loc}: ${detail}`;
}

async function inspectUiBundle(
	paths: Map<string, string>,
	source: string,
	lockedSeeds?: ReadonlyMap<string, AcceptedCatalogSeed>
): Promise<string[]> {
	const issues: string[] = [];
	if (Buffer.byteLength(source) > 2 * 1024 * 1024) {
		return ['ui-part-code exceeds 2 MiB bundle size limit'];
	}
	let files: Array<{ path: string; content: string }>;
	try {
		files = uiBundle.parse(JSON.parse(source)).files;
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		return [`Invalid ui-part-code JSON bundle: ${msg}`];
	}
	const allExpectedSvelte = new Set(paths.values());
	const expectedFiles = new Set(paths.values());
	const seenCompanions = new Set<string>();
	const seenLocked = new Set<string>();
	const seenCounts = new Map<string, number>();
	const { compile } = await import('svelte/compiler');
	for (const { path, content } of files) {
		if (!expectedFiles.delete(path)) {
			const locked = lockedSeeds?.get(path);
			if (locked && !seenLocked.has(path)) {
				seenLocked.add(path);
				if (content !== locked.content) {
					issues.push(
						`${path}: Locked building block was modified (content/sha256 mismatch with accepted source)`
					);
					continue;
				}
				if (path.endsWith('.svelte')) {
					try {
						compile(content, { filename: path, generate: 'client', modernAst: true });
					} catch (error) {
						issues.push(formatCompileError(path, error));
					}
				} else {
					issues.push(...companionFileIssues(path, content));
				}
				continue;
			}
			if (companionOwnerSveltePath(path, allExpectedSvelte) && !seenCompanions.has(path)) {
				seenCompanions.add(path);
				issues.push(...companionFileIssues(path, content));
				continue;
			}
			issues.push(`${path}: Unexpected file in ui-part-code (not listed in prepared-targets or locked building blocks)`);
			continue;
		}
		let ast: AST.Root;
		try {
			ast = compile(content, { filename: path, generate: 'client', modernAst: true }).ast;
		} catch (error) {
			issues.push(formatCompileError(path, error));
			continue;
		}
		const markers: Array<{ part: string | undefined }> = [];
		collectDataParts(ast.fragment, markers);
		for (const { part } of markers) {
			if (!part) {
				issues.push(`${path}: data-part attribute must be a static string literal`);
				continue;
			}
			const expectedPath = paths.get(part);
			if (!expectedPath) {
				issues.push(`${path}: Unexpected data-part="${part}" (not in prepared-targets)`);
				continue;
			}
			if (expectedPath !== path) {
				issues.push(`${path}: data-part="${part}" belongs in ${expectedPath}, not ${path}`);
				continue;
			}
			seenCounts.set(part, (seenCounts.get(part) ?? 0) + 1);
		}
	}
	for (const missingPath of expectedFiles) {
		issues.push(`${missingPath}: Missing required file in ui-part-code bundle`);
	}
	for (const [part, expectedPath] of paths.entries()) {
		const count = seenCounts.get(part) ?? 0;
		if (count === 0) {
			issues.push(`${expectedPath}: Missing data-part="${part}" (must appear exactly once in ${expectedPath})`);
		} else if (count > 1) {
			issues.push(`${expectedPath}: Duplicate data-part="${part}" (found ${count} times; must appear exactly once in ${expectedPath})`);
		}
	}
	return issues;
}

/** Non-browser check for code-part repair loop: Svelte compile + exact files + single data-part per part. */
export async function uiModuleCheckIssues(
	preparedTargets: unknown,
	source: unknown,
	contractPartToPath?: ReadonlyMap<string, string>
): Promise<string[]> {
	if (!Array.isArray(preparedTargets) || preparedTargets.length === 0) return [];
	if (typeof source !== 'string') return ['ui-part-code must be a JSON string'];
	const paths = new Map<string, string>(contractPartToPath ?? []);
	for (const row of preparedTargets) {
		if (!isRecord(row) || typeof row.part !== 'string' || typeof row.path !== 'string') continue;
		if (row.part.trim() && !paths.has(row.part)) paths.set(row.part, row.path);
	}
	if (paths.size === 0) return [];
	return inspectUiBundle(paths, source);
}

/** Non-browser check for code-part repair loop: pinned field access check (same check as remote tester). */
export function uiTargetFieldIssues(
	root: string,
	planCommit: unknown,
	preparedTargets: unknown,
	source: unknown
): string[] {
	if (typeof planCommit !== 'string' || typeof source !== 'string') return [];
	try {
		const facts = readUiTargetApis(root, planCommit, preparedTargets);
		assertUiTargetFields(facts, source);
		return [];
	} catch (error) {
		const msg = error instanceof Error && error.message.trim() ? error.message.trim() : String(error);
		return [msg];
	}
}

// Compile in memory. Never import the generated JavaScript or resolve its dependencies.
export async function checkUiModule(inputs: Record<string, unknown>, root: string = process.cwd()) {
	const source = inputs['ui-part-code'];
	if (typeof source !== 'string') {
		throw coded('MODULE_UNIT_TESTS_FAILED', 'ui-part-code must be a JSON string');
	}
	let paths: Map<string, string>;
	let planSha256: string;
	try {
		({ paths, planSha256 } = partPaths(inputs));
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		throw coded('MODULE_UNIT_TESTS_FAILED', `Invalid prepared UI module inputs: ${msg}`);
	}
	const lockedSeeds = resolveLockedBundleSeeds(root, inputs);
	const issues = await inspectUiBundle(paths, source, lockedSeeds);
	if (issues.length > 0) {
		throw coded('MODULE_UNIT_TESTS_FAILED', issues.join('; '));
	}
	return {
		codeSha256: createHash('sha256').update(source).digest('hex'),
		planSha256,
		paths: [...new Set(paths.values())],
		parts: [...paths.keys()]
	};
}
