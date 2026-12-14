import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'svelte/compiler';
import type { z } from 'zod';
import { isChatSharedBuildingBlock } from '../../../configs/agents-providers/chatSharedPartsConfig';
import { approvedCatalogComponents } from './uiWiringComposition';
import type { wiring } from './uiWiringPlan';

export type UiBundleFile = { path: string; content: string };

export type MergedUiBundle = {
	mergedJson: string;
	files: Map<string, string>;
	returnedPaths: string[];
	carriedOverPaths: string[];
	ignoredLockedPaths: string[];
	lockedViolations: string[];
};

export type AcceptedCatalogSeed = {
	content: string;
	sourceBuild: string;
	sha256: string;
	locked: boolean;
	props?: string[];
};

/** Parse a serialized `{"files":[{"path","content"}]}` ui-part-code string. */
export function parseUiBundleFiles(raw: unknown): UiBundleFile[] | null {
	if (typeof raw !== 'string' || !raw.trim()) return null;
	try {
		const parsed = JSON.parse(raw) as { files?: unknown };
		if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.files)) return null;
		const out: UiBundleFile[] = [];
		for (const entry of parsed.files) {
			if (!entry || typeof entry !== 'object') return null;
			const f = entry as { path?: unknown; content?: unknown };
			if (typeof f.path !== 'string' || !f.path.trim() || typeof f.content !== 'string') return null;
			out.push({ path: f.path, content: f.content });
		}
		return out;
	} catch {
		return null;
	}
}

/** Merge a partial or full repair output onto previously delivered files; locked building blocks and preserved visual-repair siblings cannot be overwritten. */
export function mergeUiBundleFiles(
	previousFiles: ReadonlyMap<string, string>,
	rawCurrent: unknown,
	lockedFiles?: ReadonlyMap<string, AcceptedCatalogSeed>,
	preserveUnchanged?: ReadonlyMap<string, string>
): MergedUiBundle | null {
	const current = parseUiBundleFiles(rawCurrent);
	if (!current) return null;
	const files = new Map<string, string>(previousFiles);
	if (lockedFiles) {
		for (const [p, seed] of lockedFiles) files.set(p, seed.content);
	}
	if (preserveUnchanged) {
		for (const [p, content] of preserveUnchanged) files.set(p, content);
	}
	const returnedSet = new Set<string>();
	const ignoredLockedPaths: string[] = [];
	const lockedViolations: string[] = [];
	for (const f of current) {
		const locked = lockedFiles?.get(f.path);
		if (locked) {
			ignoredLockedPaths.push(f.path);
			files.set(f.path, locked.content);
			lockedViolations.push(
				`${f.path} — Locked accepted building block (sha256 ${locked.sha256.slice(0, 12)}) must not be returned or modified; model version ignored`
			);
			continue;
		}
		const preserved = preserveUnchanged?.get(f.path);
		if (preserved !== undefined) {
			files.set(f.path, preserved);
			continue;
		}
		files.set(f.path, f.content);
		returnedSet.add(f.path);
	}
	const returnedPaths = [...returnedSet];
	const carriedOverPaths = [...files.keys()].filter((p) => !returnedSet.has(p));
	const mergedJson = JSON.stringify({
		files: [...files.entries()].map(([path, content]) => ({ path, content }))
	});
	return { mergedJson, files, returnedPaths, carriedOverPaths, ignoredLockedPaths, lockedViolations };
}

/** Extract top-level `$props()` destructured prop names from a Svelte 5 component. */
export function extractPropsFromSvelte(source: string): Set<string> | null {
	try {
		const ast = parse(source, { modern: true });
		const body = (ast.instance?.content as { body?: Array<Record<string, unknown>> } | undefined)?.body;
		if (!Array.isArray(body)) return null;
		for (const stmt of body) {
			if (stmt.type !== 'VariableDeclaration') continue;
			const decls = stmt.declarations as Array<Record<string, unknown>> | undefined;
			for (const decl of decls ?? []) {
				const init = decl.init as { type?: string; callee?: { type?: string; name?: string } } | undefined;
				if (init?.type !== 'CallExpression' || init.callee?.name !== '$props') continue;
				const id = decl.id as { type?: string; properties?: Array<Record<string, unknown>> } | undefined;
				if (id?.type !== 'ObjectPattern' || !Array.isArray(id.properties)) return null;
				const names = new Set<string>();
				for (const prop of id.properties) {
					if (prop.type === 'RestElement') return null;
					const key = prop.key as { type?: string; name?: string } | undefined;
					if (key?.type === 'Identifier' && typeof key.name === 'string') names.add(key.name);
				}
				return names;
			}
		}
		return null;
	} catch {
		return null;
	}
}

function readBundleFromReceipt(receiptPath: string): UiBundleFile[] | null {
	if (!existsSync(receiptPath)) return null;
	try {
		const receipt = JSON.parse(readFileSync(receiptPath, 'utf8')) as {
			status?: string;
			actions?: Array<{ action?: string; request?: { part?: unknown } }>;
		};
		if (receipt.status === 'smoke') return null;
		const actions = receipt.actions ?? [];
		for (let i = actions.length - 1; i >= 0; i--) {
			const act = actions[i];
			if (act.action !== 'module-tests:invoke' && act.action !== 'part-tester:run') continue;
			const files = parseUiBundleFiles(act.request?.part);
			if (files?.length) return files;
		}
		return null;
	} catch {
		return null;
	}
}

/** Collect all component paths required for a plan (excluding read-only reused catalog paths). */
export function requiredBundlePaths(
	plan: z.infer<typeof wiring>,
	reusedPaths?: ReadonlySet<string>
): string[] {
	const paths = new Set<string>();
	for (const b of plan.bindings) {
		if (b.component && !reusedPaths?.has(b.component)) paths.add(b.component);
	}
	for (const c of approvedCatalogComponents(plan.target, plan.bindings)) {
		if (c.component && !reusedPaths?.has(c.component)) paths.add(c.component);
	}
	return [...paths];
}

/**
 * Find accepted catalog component files whose `$props()` contract matches this plan's
 * non-route bindings for that path exactly. Never reuses a component whose props changed.
 */
export function resolveAcceptedCatalogFiles(
	root: string,
	plan: z.infer<typeof wiring>,
	reusedPaths?: ReadonlySet<string>
): Map<string, AcceptedCatalogSeed> {
	const seeded = new Map<string, AcceptedCatalogSeed>();
	const catalogPaths = approvedCatalogComponents(plan.target, plan.bindings)
		.map((c) => c.component)
		.filter((p) => !reusedPaths?.has(p));
	if (!catalogPaths.length) return seeded;
	const acceptedListPath =
		process.env.HARNESS_ACCEPTED_LIST_PATH?.trim() || join(root, 'output/ember/opus/accepted/v13.txt');
	if (!existsSync(acceptedListPath)) return seeded;
	const entries = readFileSync(acceptedListPath, 'utf8')
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.map((l) => l.split(/\s+/))
		.filter((parts) => parts.length >= 2)
		.reverse();
	for (const path of catalogPaths) {
		const plannedProps = new Set(
			plan.bindings.filter((b) => b.component === path && b.kind !== 'route').map((b) => b.prop)
		);
		if (!plannedProps.size) continue;
		const buildsRoot =
			process.env.HARNESS_ACCEPTED_BUILDS_DIR?.trim() || join(root, 'output/ember/opus/builds');
		for (const [, relBuild] of entries) {
			const receiptPath = join(buildsRoot, relBuild, 'run-receipt.json');
			const files = readBundleFromReceipt(receiptPath);
			const match = files?.find((f) => f.path === path);
			if (!match) continue;
			const acceptedProps = extractPropsFromSvelte(match.content);
			if (!acceptedProps) continue;
			const exactMatch =
				acceptedProps.size === plannedProps.size && [...plannedProps].every((p) => acceptedProps.has(p));
			if (exactMatch) {
				const sha256 = createHash('sha256').update(match.content).digest('hex');
				const locked = true;
				seeded.set(path, {
					content: match.content,
					sourceBuild: relBuild,
					sha256,
					locked,
					props: [...acceptedProps].sort()
				});
				const typesPath = path.replace(/\.svelte$/, '.types.ts');
				const typesFile = files?.find((f) => f.path === typesPath);
				if (typesFile) {
					seeded.set(typesPath, {
						content: typesFile.content,
						sourceBuild: relBuild,
						sha256: createHash('sha256').update(typesFile.content).digest('hex'),
						locked: true,
						props: []
					});
				}
				break;
			}
		}
	}
	return seeded;
}

/** Resolve locked building-block seeds (e.g. ActionButton.svelte + .types.ts) from a step's bag/inputs. */
export function resolveLockedBundleSeeds(
	root: string,
	inputs: Record<string, unknown>,
	options?: { requirePlan?: boolean }
): Map<string, AcceptedCatalogSeed> {
	const approved = inputs.approvedPlan as { uiWiring?: unknown } | undefined;
	const plan = approved?.uiWiring ?? inputs.uiWiring ?? inputs.plan;
	if (!plan || typeof plan !== 'object') {
		if (options?.requirePlan) {
			throw Object.assign(
				new Error('E_MISSING_PLAN_FOR_LOCKED_SEEDS: Cannot resolve locked building blocks without approvedPlan/uiWiring in inputs'),
				{ code: 'E_MISSING_PLAN_FOR_LOCKED_SEEDS' }
			);
		}
		return new Map();
	}
	const typedPlan = plan as { target?: unknown; bindings?: unknown };
	if (typeof typedPlan.target !== 'string' || !typedPlan.target.trim() || !Array.isArray(typedPlan.bindings)) {
		return new Map();
	}
	const reused = Array.isArray(inputs.reusedComponents)
		? new Set(
				inputs.reusedComponents
					.filter((r): r is { path: string } => Boolean(r && typeof r === 'object' && typeof (r as { path?: unknown }).path === 'string'))
					.map((r) => r.path)
			)
		: undefined;
	const all = resolveAcceptedCatalogFiles(root, plan as z.infer<typeof wiring>, reused);
	const locked = new Map<string, AcceptedCatalogSeed>();
	for (const [p, seed] of all) if (seed.locked) locked.set(p, seed);
	return locked;
}

/** Format Attempt-0 required files prompt, calling out missing catalog parts and exact-contract accepted files. */
export function formatRequiredFilesPrompt(
	allRequired: readonly string[],
	seeded: ReadonlyMap<string, AcceptedCatalogSeed>
): string {
	if (allRequired.length <= 1 && !seeded.size) return '';
	const mustWrite = allRequired.filter((p) => !seeded.has(p));
	const lines = [
		`Required bundle files (${allRequired.length} total): ${allRequired.join(', ')}.`,
		mustWrite.length
			? `Missing from the catalog — you MUST return ALL of these files in ui-part-code on attempt 0: ${mustWrite.join(', ')}.`
			: ''
	];
	if (seeded.size) {
		const lockedEntries = [...seeded.entries()].filter(([, s]) => s.locked);
		const unlockedEntries = [...seeded.entries()].filter(([, s]) => !s.locked);
		if (lockedEntries.length) {
			const lockedList = lockedEntries.map(
				([p, s]) =>
					`${p} (accepted from ${s.sourceBuild}, sha256 ${s.sha256.slice(0, 12)}${s.props?.length ? `, props: [${s.props.join(', ')}]` : ''})`
			);
			lines.push(
				`LOCKED accepted sub-parts (DO NOT write, return, or modify — only import and pass their listed props; any returned version is ignored): ${lockedList.join('; ')}.`
			);
		}
		if (unlockedEntries.length) {
			const given = unlockedEntries.map(([p, s]) => `${p} (accepted from ${s.sourceBuild}, exact contract match)`);
			lines.push(
				`Already provided as given files (do NOT rewrite unless you must change them; omitted files are kept unchanged): ${given.join('; ')}.`
			);
		}
	}
	return lines.filter(Boolean).join('\n');
}

/** Format repair-attempt prompt listing existing files in the base bundle. */
export function formatExistingBundleFilesPrompt(files: readonly UiBundleFile[]): string {
	if (!files.length) return '';
	return [
		'Files currently in the base bundle (kept unchanged if you omit them):',
		...files.map((f) => `- ${f.path}`),
		'Return ONLY the files you change in {"files":[{"path":"...","content":"..."}]}.'
	].join('\n');
}
