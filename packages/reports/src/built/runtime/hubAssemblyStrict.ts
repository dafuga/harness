import { hubPageForRoute, hubPageRoutes } from '../hubPagesRoutes';
import { resolveHubAssembly } from './hubAssemblyRuntime';
import type {
	HubAssemblyDeps,
	HubAssemblyFailure,
	HubAssemblyInput,
	HubAssemblyManifest,
	HubAssemblyStrictProblem,
	HubAssemblyStrictRuntime,
	HubPageId,
	HubPagesProps
} from './hubAssemblyStrict.types';

/**
 * Strict opt-in resolver for live readiness: same deps/manifest as
 * resolveHubAssembly, but complete props or HubAssemblyStrictError, never
 * partial. Complete means every non-route shell+page binding resolved
 * (field string/finite number, action function, nothing missing/null)
 * with zero failures; unmapped paths and bad bindings reject, so sample
 * defaults cannot surface through a partial bag.
 */
const pascal = (page: HubPageId): string => page.charAt(0).toUpperCase() + page.slice(1);

/** Plan target -> shell/page id, derived from hubPageRoutes; unused aliases are inert. */
export const hubAssemblyTargetScope: Readonly<Record<string, HubPageId | 'shell'>> =
	Object.fromEntries([
		['HubPagesShell', 'shell'],
		...hubPageRoutes.flatMap(({ page }) => [
			[`Hub${pascal(page)}Page`, page],
			[pascal(page), page]
		])
	]) as Record<string, HubPageId | 'shell'>;

const knownPages = new Set<string>(
	Object.values(hubAssemblyTargetScope).filter((s) => s !== 'shell')
);

/** Rejection carrying resolver failures and completeness problems; never props. */
export class HubAssemblyStrictError extends Error {
	readonly failures: HubAssemblyFailure[];
	readonly problems: HubAssemblyStrictProblem[];
	constructor(failures: HubAssemblyFailure[], problems: HubAssemblyStrictProblem[]) {
		super(`incomplete Hub assembly: ${failures.length} failure(s), ${problems.length} problem(s)`);
		this.name = 'HubAssemblyStrictError';
		this.failures = failures;
		this.problems = problems;
	}
}

type P = HubAssemblyStrictProblem;
type Props = HubPagesProps;
type Selected = { page: HubPageId | null; problems: P[] };

function problem(scope: string, prop: string, code: P['code'], message: string): P {
	return { scope, prop, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type Scope = HubPageId | 'shell';
interface StrictRow {
	prop: string;
	kind: 'field' | 'action';
	scope: HubPageId | 'shell';
}
type Extracted = { rows: StrictRow[]; problems: P[] };

/** Classify one binding row; null when out of scope or already reported. */
function classifyRow(
	target: string,
	kind: string,
	prop: string,
	ctx: { page: HubPageId; seen: Set<string>; problems: P[] }
): StrictRow | null {
	const { page, seen, problems } = ctx;
	const scope = hubAssemblyTargetScope[target];
	if (scope === undefined) {
		problems.push(problem(target, prop, 'UNKNOWN_TARGET', 'unknown target'));
		return null;
	}
	if ((scope !== 'shell' && scope !== page) || kind === 'route') return null;
	if (kind !== 'field' && kind !== 'action') {
		problems.push(problem(scope, prop, 'UNKNOWN_KIND', 'unknown binding kind'));
		return null;
	}
	const key = `${target}::${prop}`;
	if (seen.has(key)) {
		problems.push(problem(scope, prop, 'DUPLICATE_PROP', 'duplicate prop'));
		return null;
	}
	seen.add(key);
	return { prop, kind, scope };
}

function planRows(plan: unknown, problems: P[]): { target: string; kind: string; prop: string }[] {
	if (!isRecord(plan) || typeof plan.target !== 'string' || !Array.isArray(plan.bindings)) {
		problems.push(problem('manifest', '', 'MALFORMED_MANIFEST', 'malformed plan'));
		return [];
	}
	const rows: { target: string; kind: string; prop: string }[] = [];
	for (const binding of plan.bindings) {
		const kind = isRecord(binding) ? binding.kind : undefined;
		const prop = isRecord(binding) ? binding.prop : undefined;
		if (typeof kind !== 'string' || typeof prop !== 'string') {
			problems.push(problem(plan.target, '', 'MALFORMED_MANIFEST', 'malformed binding'));
			continue;
		}
		rows.push({ target: plan.target, kind, prop });
	}
	return rows;
}

/** In-scope field/action bindings, read defensively from the manifest. */
function extractRows(manifest: HubAssemblyManifest, page: HubPageId): Extracted {
	const problems: P[] = [];
	const rows: StrictRow[] = [];
	const seen = new Set<string>();
	const plans: unknown = (manifest as { plans?: unknown } | null)?.plans;
	if (!Array.isArray(plans)) {
		return { rows, problems: [problem('manifest', '', 'MALFORMED_MANIFEST', 'no plans array')] };
	}
	for (const plan of plans) {
		for (const raw of planRows(plan, problems)) {
			const row = classifyRow(raw.target, raw.kind, raw.prop, { page, seen, problems });
			if (row) rows.push(row);
		}
	}
	return { rows, problems };
}

function checkExpected(
	scope: Scope,
	expected: StrictRow[],
	bag: Record<string, unknown>,
	problems: P[]
): void {
	for (const row of expected) {
		const value = bag[row.prop];
		if (!(row.prop in bag) || value === undefined) {
			problems.push(problem(scope, row.prop, 'MISSING_PROP', `missing ${row.kind} ${row.prop}`));
		} else if (value === null) {
			problems.push(problem(scope, row.prop, 'NULL_PROP', `null ${row.kind} prop ${row.prop}`));
		} else if (
			row.kind === 'action'
				? typeof value !== 'function'
				: typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))
		) {
			problems.push(problem(scope, row.prop, 'UNSUPPORTED_PROP_TYPE', 'unsupported prop'));
		}
	}
}

function checkUnexpected(
	scope: Scope,
	expected: StrictRow[],
	bag: Record<string, unknown>,
	problems: P[]
): void {
	const expectedProps = new Set(expected.map((row) => row.prop));
	for (const key of Object.keys(bag)) {
		if (expectedProps.has(key)) continue;
		if (scope === 'shell' && key === 'pathname' && typeof bag[key] === 'string') continue;
		const code =
			scope === 'shell' && key === 'pathname' ? 'UNSUPPORTED_PROP_TYPE' : 'UNEXPECTED_PROP';
		problems.push(problem(scope, key, code, `unexpected prop ${key} in ${scope} bag`));
	}
}

function checkBag(scope: Scope, expected: StrictRow[], bag: unknown, problems: P[]): void {
	if (expected.length === 0) {
		problems.push(problem(scope, '', 'MISSING_BAG', `no ${scope} bindings in manifest`));
	} else if (!isRecord(bag)) {
		problems.push(problem(scope, '', 'MISSING_BAG', `no ${scope} bag supplied`));
	} else {
		checkExpected(scope, expected, bag, problems);
		checkUnexpected(scope, expected, bag, problems);
	}
}

function bagProblems(props: Props, rows: StrictRow[], page: HubPageId): P[] {
	const problems: P[] = [];
	checkBag(
		'shell',
		rows.filter((row) => row.scope === 'shell'),
		props.shell,
		problems
	);
	checkBag(
		page,
		rows.filter((row) => row.scope === page),
		props.views?.[page],
		problems
	);
	for (const view of Object.keys(props.views ?? {})) {
		if (view !== page)
			problems.push(problem('views', view, 'UNEXPECTED_VIEW', `unexpected view ${view}`));
	}
	return problems;
}

/** Completeness problems for resolved props; shell pathname string is routing, not factory data. */
export function validateHubAssemblyComplete(
	props: HubPagesProps,
	manifest: HubAssemblyManifest,
	page: HubPageId
): HubAssemblyStrictProblem[] {
	if (!knownPages.has(page))
		return [problem('route', 'page', 'UNMAPPED_ROUTE', `unknown Hub page ${String(page)}`)];
	const { rows, problems } = extractRows(manifest, page);
	return [...problems, ...bagProblems(props, rows, page)];
}

function selectedPage(input: HubAssemblyInput): Selected {
	const unmapped = (message: string): P[] => [problem('route', 'route', 'UNMAPPED_ROUTE', message)];
	if (input.page !== undefined) {
		if (!knownPages.has(input.page)) {
			return { page: null, problems: unmapped(`unknown Hub page ${input.page}`) };
		}
		if (input.route !== undefined && hubPageForRoute(input.route) !== input.page) {
			return { page: null, problems: unmapped('path does not map to the selected page') };
		}
		return { page: input.page, problems: [] };
	}
	if (input.route === undefined)
		return { page: null, problems: unmapped('no page or route supplied') };
	const page = hubPageForRoute(input.route);
	return page === null
		? { page: null, problems: unmapped('path does not map to a Hub page') }
		: { page, problems: [] };
}

/** Complete props or HubAssemblyStrictError; partial props are never returned. */
export async function resolveHubAssemblyStrict(
	deps: HubAssemblyDeps,
	input: HubAssemblyInput
): Promise<HubPagesProps> {
	const selected = selectedPage(input);
	if (selected.page === null) throw new HubAssemblyStrictError([], selected.problems);
	const { rows, problems } = extractRows(deps.manifest, selected.page);
	if (problems.length > 0) throw new HubAssemblyStrictError([], problems);
	const result = await resolveHubAssembly(deps, input);
	const bag = bagProblems(result.props, rows, selected.page);
	if (result.failures.length > 0 || bag.length > 0) {
		throw new HubAssemblyStrictError(result.failures, bag);
	}
	return result.props;
}

/** Bind deps once; the returned resolver is the strict opt-in entry point. */
export function createHubAssemblyStrictRuntime(deps: HubAssemblyDeps): HubAssemblyStrictRuntime {
	return { resolve: (input) => resolveHubAssemblyStrict(deps, input) };
}
