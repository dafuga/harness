import { basename } from 'node:path';
import { approvedCatalogComponents } from './uiWiringComposition';

export interface BuildFileContractInput {
	plan?: {
		target?: string;
		bindings?: ReadonlyArray<{ component?: string }>;
	};
	preparedTargets?: unknown;
	reusedPaths?: ReadonlySet<string>;
	lockedPaths?: ReadonlySet<string>;
}

export interface BuildFileContract {
	/** Ordered list of all Svelte paths required in the complete bundle. */
	requiredPaths: string[];
	/** Set of all Svelte paths allowed in ui-part-code (requiredPaths + lockedPaths). */
	allowedPaths: Set<string>;
	/** Canonical partName -> path map for every allowed/required Svelte file. */
	partToPath: Map<string, string>;
	/** Sub-part paths required by the plan/composition beyond primary preparedTargets. */
	subPartPaths: string[];
	/** Locked accepted building block paths (cannot be modified by the model). */
	lockedPaths: Set<string>;
	/** Read-only catalog paths committed at planCommit (excluded from ui-part-code). */
	reusedPaths: Set<string>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Single source of truth for which files are allowed and required in a UI build bundle.
 * Used by prepared-targets checks, monolith checks, "Unexpected file" checks, bundle merge,
 * prompts, locking, and pin preflight so no two rules can contradict each other.
 */
export function resolveBuildFileContract(input: BuildFileContractInput): BuildFileContract {
	const reusedPaths = new Set<string>(input.reusedPaths ?? []);
	const lockedPaths = new Set<string>(input.lockedPaths ?? []);
	const partToPath = new Map<string, string>();
	const primaryPaths = new Set<string>();
	const ordered: string[] = [];

	const addPath = (path: string, explicitPart?: string, isPrimary = false) => {
		if (!path || !path.endsWith('.svelte')) return;
		if (reusedPaths.has(path) && !lockedPaths.has(path)) return;
		if (isPrimary) primaryPaths.add(path);
		if (!ordered.includes(path)) ordered.push(path);
		const part = explicitPart?.trim() || basename(path, '.svelte');
		if (!partToPath.has(part)) partToPath.set(part, path);
	};

	if (Array.isArray(input.preparedTargets)) {
		for (const row of input.preparedTargets) {
			if (!isRecord(row) || typeof row.path !== 'string') continue;
			addPath(row.path, typeof row.part === 'string' ? row.part : undefined, true);
		}
	}
	for (const b of input.plan?.bindings ?? []) {
		if (typeof b.component === 'string') addPath(b.component);
	}
	if (input.plan?.target) {
		for (const c of approvedCatalogComponents(input.plan.target, input.plan.bindings)) {
			addPath(c.component, c.name);
		}
	}
	for (const p of lockedPaths) addPath(p);

	const allowedPaths = new Set<string>(ordered);
	const subPartPaths = ordered.filter((p) => !primaryPaths.has(p) && !lockedPaths.has(p));
	return {
		requiredPaths: ordered,
		allowedPaths,
		partToPath,
		subPartPaths,
		lockedPaths,
		reusedPaths
	};
}
