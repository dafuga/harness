// @harness-uid u_kw7hf3onif
import { verifiedPageDependency } from './factoryUiPageDependencies';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

const text = z.string().refine((value) => value.trim().length > 0);
const names = z.array(text).refine((values) => new Set(values).size === values.length);
const component = z.object({
	path: text.optional(),
	componentName: text.optional(),
	content: text.optional(),
	description: z.string().optional(),
	sharedDependencies: names.optional()
});
const uiPlan = z.object({
	schemaVersion: z.literal(1),
	item: text.optional(),
	name: text,
	parts: names,
	sections: z.array(component.extend({ id: text })),
	shared: z.array(component.extend({ name: text }))
});
const part = z.union([
	text,
	component.extend({ name: text, id: text, part: text, title: text }).partial()
]);
const parts = z.array(part).min(1);
const binding = z.object({
	item: text.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
	buildName: text,
	planPath: text.regex(/^(?!.*(?:^|\/)\.{1,2}\/)(?:[^/\\\0]+\/)*plan\.json$/),
	planSha256: text,
	planCommit: text.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	targets: z.array(text).length(1),
	plan: z.object({
		item: text,
		name: text,
		branch: text,
		from: text,
		target: text,
		parts,
		remainingParts: parts.optional(),
		plannedParts: parts.optional(),
		plannedPartNames: names.optional()
	})
});

function invalid(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

// Read only local, literal Git objects. Do not fetch a missing partial-clone blob.
function git(root: string, ...args: string[]) {
	const flags = ['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs'];
	try {
		return execFileSync('git', [...flags, ...args], {
			cwd: root,
			env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 16 * 1024 * 1024
		});
	} catch {
		return invalid('Cannot read the pinned UI plan or source tree');
	}
}

function snapshot(root: string, request: z.infer<typeof binding>) {
	const { planPath, planCommit, planSha256 } = request;
	// Expanding to the repository's complete commit ID rejects tags and abbreviated IDs.
	const commit = git(root, 'rev-parse', '--verify', planCommit + '^{commit}');
	if (commit.toString().trim() !== planCommit) invalid('Expected a pinned plan commit');
	const files = new Map<string, string>();
	const tree = git(root, 'ls-tree', '-rtz', planCommit, '--', planPath, 'src', 'packages');
	for (const entry of tree.toString().split('\0')) {
		const tab = entry.indexOf('\t');
		if (tab >= 0) files.set(entry.slice(tab + 1), entry.slice(0, tab));
	}
	const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(files.get(planPath) ?? '')?.[1];
	if (!blob) invalid('Missing committed plan file');
	const bytes = git(root, 'cat-file', 'blob', blob);
	if (createHash('sha256').update(bytes).digest('hex') !== planSha256)
		invalid('Plan digest mismatch');
	return { files, bytes };
}

function readPlan(bytes: Buffer, supplied: unknown) {
	let value: unknown;
	try {
		value = JSON.parse(bytes.toString());
	} catch {
		return invalid('Invalid committed plan JSON');
	}
	const result = uiPlan.safeParse(value);
	if (!result.success || !isDeepStrictEqual(value, supplied)) invalid('Committed UI plan mismatch');
	return result.data;
}

const scope = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w]*\.svelte$/;

function checkPath(root: string, path: string, files: Map<string, string>) {
	if (!scope.test(path)) invalid('Expected a scoped Svelte source path');
	let current = '';
	for (const segment of path.split('/')) {
		current = current ? current + '/' + segment : segment;
		const entry = files.get(current);
		const leaf = current === path;
		if (entry && !entry.startsWith(leaf ? '100' : '040000 tree '))
			invalid('Invalid committed source path');
		const stats = lstatSync(join(root, current), { throwIfNoEntry: false });
		if (stats && !(leaf ? stats.isFile() : stats.isDirectory()))
			invalid('Unsafe working tree path');
	}
}

function resolveFile(root: string, files: Map<string, string>, name: string, declared?: string) {
	const filename = name + '.svelte';
	if (declared && basename(declared) !== filename) invalid('Component name and path disagree');
	const matches = declared
		? [declared]
		: [...files.keys()].filter((path) => scope.test(path) && basename(path) === filename);
	if (matches.length !== 1) invalid('Expected one exact component path');
	checkPath(root, matches[0], files);
	return matches[0];
}

function catalog(plan: z.infer<typeof uiPlan>) {
	const entries = new Map<string, z.infer<typeof component>>();
	const shared = new Set(plan.shared.map((entry) => entry.name));
	for (const entry of plan.sections) entries.set(entry.id, entry);
	for (const entry of plan.shared) entries.set(entry.name, entry);
	if (entries.size !== plan.sections.length + plan.shared.length) invalid('Ambiguous plan part');
	if (entries.size !== plan.parts.length || plan.parts.some((id) => !entries.has(id)))
		invalid('Incomplete UI plan');
	return { shared, entries };
}

function partName(value: z.infer<typeof part>) {
	if (typeof value === 'string') return value;
	return value.name ?? value.id ?? value.part ?? value.title ?? invalid('Unnamed UI part');
}

function checkIdentity(request: z.infer<typeof binding>, approved: z.infer<typeof uiPlan>) {
	const { plan, buildName, item, planCommit, targets } = request;
	if (
		plan.name !== buildName ||
		approved.name !== buildName ||
		(approved.item !== undefined && approved.item !== item) ||
		item !== plan.item ||
		plan.branch !== 'build/' + item ||
		plan.from !== planCommit ||
		plan.target !== targets[0]
	)
		invalid('Settled build does not match the pinned request');
}

function settled(plan: z.infer<typeof binding>['plan'], allowed: string[]) {
	const selected = plan.remainingParts ?? plan.parts;
	if (!isDeepStrictEqual(selected, plan.parts)) invalid('Inconsistent remaining parts');
	const remaining = selected.map(partName);
	const planned = (plan.plannedParts ?? plan.parts).map(partName);
	if (
		!names.safeParse(remaining).success ||
		!names.safeParse(planned).success ||
		planned.some((name) => !allowed.includes(name)) ||
		remaining.some((name) => !planned.includes(name))
	)
		invalid('Invalid settled parts');
	if (plan.plannedPartNames && !isDeepStrictEqual(plan.plannedPartNames, planned))
		invalid('Inconsistent planned parts');
	return selected;
}

function checkBinding(value: z.infer<typeof part>, row: z.infer<typeof component>) {
	if (typeof value === 'string') return;
	for (const key of ['path', 'componentName', 'content', 'sharedDependencies'] as const) {
		if (value[key] !== undefined && !isDeepStrictEqual(value[key], row[key]))
			invalid('Part differs from the committed plan');
	}
}

export type ReusedCatalogComponent = {
	part: string;
	path: string;
	componentName: string;
	commit: string;
	blob: string;
};

/** Verify that reused catalog component files on disk match their pinned Git blob at planCommit. */
export function verifyReusedUnchanged(
	root: string,
	reused: readonly ReusedCatalogComponent[]
): string[] {
	const issues: string[] = [];
	for (const item of reused) {
		const full = join(root, item.path);
		if (!existsSync(full)) continue;
		const buf = readFileSync(full);
		const algo = item.blob.length === 64 ? 'sha256' : 'sha1';
		const digest = createHash(algo).update(`blob ${buf.length}\0`).update(buf).digest('hex');
		if (digest !== item.blob) {
			issues.push(
				`${item.path} — Reused catalog component file was modified on disk (expected unchanged blob from ${item.commit})`
			);
		}
	}
	return issues;
}

/**
 * Run the same request and approvedPlan structural validation as prepareUiTargets
 * without requiring Git object lookup, so pin preflight fails closed on the exact
 * same INVALID_BUILD_REQUEST errors (for example, empty approvedPlan.parts).
 */
export function validateUiBuildRequestShape(req: Record<string, unknown>): string[] {
	try {
		const parsed = binding.safeParse(req);
		if (!parsed.success) invalid('Missing UI target or plan binding');
		const request = parsed.data;
		const approvedResult = uiPlan.safeParse(req.approvedPlan);
		if (!approvedResult.success) invalid('Committed UI plan mismatch');
		const approved = approvedResult.data;
		checkIdentity(request, approved);
		const { entries } = catalog(approved);
		for (const value of settled(request.plan, approved.parts)) {
			const name = partName(value);
			const entry = entries.get(name);
			if (!entry) invalid('Missing component definition');
			const content = entry.content ?? entry.description;
			if (!content?.trim()) invalid('Missing component content');
		}
		return [];
	} catch (err) {
		return [`INVALID_BUILD_REQUEST: ${err instanceof Error ? err.message : String(err)}`];
	}
}

/** Prepare only the remaining files and their review criteria. Approval belongs to the caller. */
export function prepareUiTargets(root: string, req: Record<string, unknown>) {
	const parsed = binding.safeParse(req);
	if (!parsed.success) invalid('Missing UI target or plan binding');
	const request = parsed.data;
	const { files, bytes } = snapshot(root, request);
	const approved = readPlan(bytes, req.approvedPlan);
	checkIdentity(request, approved);
	const { shared, entries } = catalog(approved);
	const target = request.targets[0];
	const prepared: Array<{
		part: string;
		target: string;
		path: string;
		componentName: string;
		content: string;
		sharedDependencies: string[];
		planSha256: string;
	}> = [];
	const reused: ReusedCatalogComponent[] = [];
	for (const value of settled(request.plan, approved.parts)) {
		const part = partName(value);
		const entry = entries.get(part);
		if (!entry) invalid('Missing component definition');
		const componentName =
			entry.componentName ?? (entry.path ? basename(entry.path, '.svelte') : part);
		const path = resolveFile(root, files, componentName, entry.path);
		const content = entry.content ?? entry.description;
		if (!content?.trim()) invalid('Missing component content');
		const sharedDependencies = entry.sharedDependencies ?? [];
		const verified = (name: string) =>
			verifiedPageDependency(files, request.planSha256, part, name);
		if (sharedDependencies.some((name) => name === part || !(shared.has(name) || verified(name))))
			invalid('Unknown shared dependency');
		const row = { part, target: path, path, componentName, content, sharedDependencies };
		checkBinding(value, row);
		const existingBlob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(files.get(path) ?? '')?.[1];
		if (target === 'page' && shared.has(part) && existingBlob) {
			reused.push({ part, path, componentName, commit: request.planCommit, blob: existingBlob });
			continue;
		}
		prepared.push({ ...row, planSha256: request.planSha256 });
	}
	if (!prepared.length) invalid('No remaining targets to build');
	if (target === 'page') {
		const preparedParts = new Set(prepared.map((r) => r.part));
		const reusedParts = new Set(reused.map((r) => r.part));
		const existsInCatalog = (name: string) => {
			if (reusedParts.has(name)) return true;
			const entry = entries.get(name);
			const compName = entry?.componentName ?? (entry?.path ? basename(entry.path, '.svelte') : name);
			const matches = entry?.path
				? [entry.path]
				: [...files.keys()].filter((p) => scope.test(p) && basename(p) === compName + '.svelte');
			return matches.some((p) => /^100(?:644|755) blob [a-f0-9]+$/.test(files.get(p) ?? ''));
		};
		for (const row of prepared) {
			for (const dep of row.sharedDependencies) {
				if (
					!preparedParts.has(dep) &&
					!existsInCatalog(dep) &&
					!verifiedPageDependency(files, request.planSha256, row.part, dep)
				) {
					invalid(
						`Missing shared component "${dep}": neither committed in the catalog at plan commit ${request.planCommit.slice(0, 12)} nor included in this page build's targets`
					);
				}
			}
		}
		for (const entry of approved.shared) {
			if (!preparedParts.has(entry.name) && !existsInCatalog(entry.name)) {
				invalid(
					`Missing shared component "${entry.name}": neither committed in the catalog at plan commit ${request.planCommit.slice(0, 12)} nor included in this page build's targets`
				);
			}
		}
	}
	if (
		!['page', 'component', 'feature'].includes(target) &&
		prepared.some((row) => row.path !== target)
	)
		invalid('Target is outside the settled build');
	const judgeRows = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	return { ok: true, prepared, judgeRows, ...(reused.length ? { reused } : {}) };
}
