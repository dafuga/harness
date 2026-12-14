// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { ReusedCatalogComponent } from './factoryRunUiTargets.types';
import {
	binding,
	catalog,
	checkBinding,
	checkIdentity,
	invalid,
	partName,
	readPlan,
	resolveFile,
	scope,
	settled,
	snapshot,
	uiPlan
} from './factoryRunUiTargetsSchema';
import { verifiedPageDependency } from './factoryUiPageDependencies';

export type { ReusedCatalogComponent } from './factoryRunUiTargets.types';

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
