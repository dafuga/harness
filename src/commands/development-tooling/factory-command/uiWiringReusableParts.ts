import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isChatSharedBuildingBlock } from '../../../configs/agents-providers/chatSharedPartsConfig';

export interface ReusablePartEntry {
	name: string;
	path: string;
	purpose: string;
	fields: string[];
	operations: string[];
	routeProps: string[];
}

type PlanBindingLike = {
	component?: string;
	kind?: string;
	prop?: string;
	factory?: string;
	label?: string;
};

type PlanLike = {
	target?: string;
	kind?: string;
	bindings?: readonly PlanBindingLike[];
	reuseExceptions?: Record<string, string>;
};

const EXCLUDED_TARGETS = new Set(['HubPagesShell', 'ChiefOfStaffWidget', 'HubPageStateFrame']);
const GENERIC_FIELDS = new Set([
	'loading',
	'loadError',
	'title',
	'subtitle',
	'projectId',
	'emptyText',
	'hasMore',
	'sampleMode',
	'disabled',
	'label',
	'variant',
	'tone',
	'countLabel'
]);
const OP_NAME_RE = /\b((?:Read|List|Send)[A-Z][A-Za-z0-9]+)\b/g;

function extractOperations(bindings: readonly PlanBindingLike[]): string[] {
	const ops = new Set<string>();
	for (const b of bindings) {
		if (b.factory && /^(?:Read|List|Send)[A-Z]/.test(b.factory)) ops.add(b.factory);
		if (typeof b.label === 'string') {
			for (const m of b.label.matchAll(OP_NAME_RE)) ops.add(m[1]);
		}
	}
	return [...ops].sort();
}

export interface ReusablePartsLookupOptions {
	pinsDir?: string;
	env?: Record<string, string | undefined>;
}

export function resolveReusablePartsDirs(root: string, opts?: ReusablePartsLookupOptions): string[] {
	const envDir = (opts?.env ?? process.env).HARNESS_REUSABLE_PARTS_DIR?.trim();
	const raw = [
		opts?.pinsDir,
		envDir,
		join(root, 'output/ember/opus/pins')
	].filter((d): d is string => Boolean(d && d.trim()));
	return [...new Set(raw)];
}

/**
 * Derive the registry of reusable parts directly from existing pinned component plans
 * (explicit `pinsDir`, `HARNESS_REUSABLE_PARTS_DIR`, or `output/ember/opus/pins/*.input.json` — no hand-kept list).
 */
export function deriveReusablePartsRegistry(
	root: string,
	opts?: ReusablePartsLookupOptions
): ReusablePartEntry[] {
	const dirs = resolveReusablePartsDirs(root, opts);
	const pinsDir = dirs.find((d) => existsSync(d));
	if (!pinsDir) return [];
	const entries: ReusablePartEntry[] = [];
	const files = readdirSync(pinsDir)
		.filter((f) => f.endsWith('.input.json'))
		.sort();
	for (const file of files) {
		try {
			const pin = JSON.parse(readFileSync(join(pinsDir, file), 'utf8')) as {
				approvedPlan?: { kind?: string; uiWiring?: PlanLike };
				uiWiring?: PlanLike;
			};
			const wiring = pin.approvedPlan?.uiWiring ?? pin.uiWiring;
			const kind = pin.approvedPlan?.kind ?? wiring?.kind;
			if (kind !== 'component' || !wiring?.target || EXCLUDED_TARGETS.has(wiring.target)) continue;
			const bindings = wiring.bindings ?? [];
			const distinctComps = new Set(bindings.map((b) => b.component).filter((c): c is string => typeof c === 'string'));
			if (distinctComps.size > 1 && !isChatSharedBuildingBlock(wiring.target)) continue;
			const primaryPath =
				bindings.find((b) => typeof b.component === 'string' && basename(b.component, '.svelte') === wiring.target)
					?.component ?? `packages/reports/src/built/components/${wiring.target}.svelte`;
			const ownBindings = bindings.filter((b) => b.component === primaryPath);
			const fields = [
				...new Set(
					ownBindings
						.filter((b) => b.kind === 'field' && typeof b.prop === 'string')
						.map((b) => b.prop!)
				)
			];
			const routeProps = [
				...new Set(
					ownBindings
						.filter((b) => b.kind === 'route' && typeof b.prop === 'string')
						.map((b) => b.prop!)
				)
			].sort();
			const operations = extractOperations(ownBindings);
			const purposeLabels = ownBindings
				.filter((b) => b.kind === 'field' && typeof b.prop === 'string' && !GENERIC_FIELDS.has(b.prop) && b.label)
				.map((b) => b.label!)
				.slice(0, 3);
			const purpose = purposeLabels.join('; ') || `${wiring.target} reusable component`;
			entries.push({
				name: wiring.target,
				path: primaryPath,
				purpose,
				fields,
				operations,
				routeProps
			});
		} catch {
			/* ignore malformed pin */
		}
	}
	return entries;
}

function resolveReuseException(
	partName: string,
	plan: PlanLike,
	approvedPlan?: Record<string, unknown>
): string | undefined {
	const direct = plan.reuseExceptions?.[partName];
	if (typeof direct === 'string' && direct.trim()) return direct.trim();
	const fromApproved = (approvedPlan?.reuseExceptions as Record<string, unknown> | undefined)?.[partName];
	if (typeof fromApproved === 'string' && fromApproved.trim()) return fromApproved.trim();
	return undefined;
}

/**
 * Preflight check: fail if a plan draws an area itself whose fields/operations/routes match
 * an existing reusable part without using it as a locked sub-part (unless exempted with a reason).
 */
export function checkPlanReusesExistingParts(
	root: string,
	plan: PlanLike,
	reusedPaths?: ReadonlySet<string>,
	approvedPlan?: Record<string, unknown>,
	opts?: ReusablePartsLookupOptions
): string[] {
	const registry = deriveReusablePartsRegistry(root, opts);
	if (!registry.length) {
		const checked = resolveReusablePartsDirs(root, opts).join(', ');
		return [
			`Reusable parts catalogue is empty (no pinned component plans found in ${checked}); sync pins or set HARNESS_REUSABLE_PARTS_DIR before running preflight`
		];
	}
	if (!plan.bindings?.length) return [];

	const usedComponents = new Set<string>(reusedPaths ?? []);
	for (const b of plan.bindings) {
		if (typeof b.component === 'string') usedComponents.add(b.component);
	}
	const primaryComponents = new Set<string>(
		[...usedComponents].filter(
			(cp) =>
				cp.includes('/pages/') ||
				/Page\.svelte$/i.test(cp) ||
				(plan.target ? basename(cp, '.svelte') === plan.target : false)
		)
	);
	const ownBindings = plan.bindings.filter((b) => typeof b.component === 'string' && primaryComponents.has(b.component));
	if (!ownBindings.length) return [];

	const issues: string[] = [];
	for (const entry of registry) {
		if (plan.target === entry.name) continue;
		if (usedComponents.has(entry.path)) continue;
		if (resolveReuseException(entry.name, plan, approvedPlan)) continue;

		// 1. Direct operation match (e.g. ReadSource -> SourceCodeView, ReadPartHistory -> ChangesOverTime).
		if (entry.operations.length) {
			const opSet = new Set(entry.operations);
			const matchedBinding = ownBindings.find((b) => {
				if (b.kind !== 'field') return false;
				if (b.factory && opSet.has(b.factory)) return true;
				if (typeof b.label === 'string') {
					for (const m of b.label.matchAll(OP_NAME_RE)) {
						if (opSet.has(m[1])) return true;
					}
				}
				return false;
			});
			if (matchedBinding) {
				issues.push(
					`Area "${matchedBinding.label ?? matchedBinding.prop}" (${matchedBinding.prop}) is ${entry.name}; use it as a locked sub-part (or add a reason in reuseExceptions.${entry.name})`
				);
				continue;
			}
		}

		// 2. Route-group match (e.g. >=2 linked-part routes like openComponent + openFactory -> LinkedPartList).
		if (entry.routeProps.length >= 2) {
			const routeSet = new Set(entry.routeProps);
			const isDetailContext = ownBindings.some((f) => f.factory === 'ReadPartDetail');
			const matchedRoutes = ownBindings.filter(
				(b) =>
					b.kind === 'route' &&
					typeof b.prop === 'string' &&
					routeSet.has(b.prop) &&
					(isDetailContext || /\bli\s+a\b/i.test(String((b as { selector?: string }).selector ?? '')))
			);
			const uniqueProps = [...new Set(matchedRoutes.map((b) => b.prop!))];
			if (uniqueProps.length >= 2) {
				const labels = [...new Set(matchedRoutes.map((b) => b.label ?? b.prop!))].slice(0, 3).join(', ');
				issues.push(
					`Area "${labels}" (${uniqueProps.join(', ')}) is ${entry.name}; use it as a locked sub-part (or add a reason in reuseExceptions.${entry.name})`
				);
			}
		}
	}
	return [...new Set(issues)];
}

/** Format the derived reusable parts catalog for the planning prompt so planners reuse them from the start. */
export function reusablePartsPromptSection(root: string, opts?: ReusablePartsLookupOptions): string {
	const registry = deriveReusablePartsRegistry(root, opts);
	if (!registry.length) return '';
	const rows = registry.map((e) => {
		const ops = e.operations.length ? ` [ops: ${e.operations.join(', ')}]` : '';
		return `- ${e.name} (${e.path}): ${e.purpose}; fields: ${e.fields.join(', ')}${ops}`;
	});
	return [
		'Available reusable parts (REUSE as locked sub-parts whenever an area matches their purpose/fields; never redraw them inline unless you record a reason in reuseExceptions.<PartName>):',
		...rows
	].join('\n');
}
