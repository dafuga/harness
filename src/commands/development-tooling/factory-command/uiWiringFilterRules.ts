// @harness-uid u_kw7hf3onif
import type {
	FilterablePlanLike,
	PlanBindingLike,
	UiFilterAllowedValues,
	UiFilterRule
} from './uiWiringFilterRules.types';

export type { UiFilterAllowedValues, UiFilterRule };

const KNOWN_FILTER_PROPS = new Set([
	'all', 'pending', 'history', 'tracker', 'claude',
	'filterall', 'filterinprogress', 'filterblocked', 'filterdone'
]);
const KNOWN_VALUE_ALIASES: Record<string, UiFilterAllowedValues> = {
	all: '*',
	history: { notIn: ['pending'] },
	inprogress: ['in-progress', 'in_progress', 'running'],
	done: ['done', 'completed']
};

function isLocalFilterBinding(b: PlanBindingLike): boolean {
	if (b.kind !== 'action' || b.factory !== 'ui-local' || !b.prop || !b.selector) return false;
	if (/filter/i.test(b.step ?? '') || /(?:^|[#.\s])(?:pg-)?filter/i.test(b.selector)) return true;
	return KNOWN_FILTER_PROPS.has(b.prop.toLowerCase());
}

function findFixtureCollection(pageProps: Record<string, unknown> | undefined): { collectionProp: string; matchField: string } | undefined {
	if (!pageProps || typeof pageProps !== 'object') return undefined;
	for (const [key, val] of Object.entries(pageProps)) {
		if (!Array.isArray(val) || !val.length) continue;
		const first = val[0] as Record<string, unknown> | undefined;
		if (!first || typeof first !== 'object') continue;
		const matchField = 'status' in first ? 'status' : 'source' in first ? 'source' : undefined;
		if (matchField) return { collectionProp: key, matchField };
	}
	return undefined;
}

function findPageCollection(plan: FilterablePlanLike, pageComp: string): { collectionProp: string; matchField: string } | undefined {
	const pop = (plan.states ?? []).find((s) => s.name === 'populated' && !s.notApplicable);
	const fromFixture = findFixtureCollection(pop?.fixtureProps?.[pageComp]);
	if (fromFixture) return fromFixture;
	const field = (plan.bindings ?? []).find(
		(b) => b.kind === 'field' && b.component === pageComp && b.prop && /^(?:tasks|requests|scheduled|items|rows|plans)$/i.test(b.prop)
	);
	if (!field?.prop) return undefined;
	return { collectionProp: field.prop, matchField: field.prop === 'scheduled' ? 'source' : 'status' };
}

function fallbackAllowedValues(actionProp: string): UiFilterAllowedValues | undefined {
	if (!KNOWN_FILTER_PROPS.has(actionProp.toLowerCase())) return undefined;
	const stem = actionProp.replace(/^filter/i, '').toLowerCase() || actionProp.toLowerCase();
	return KNOWN_VALUE_ALIASES[stem] ?? [stem];
}

function extractEmptyTextHint(plan: FilterablePlanLike, actionProp: string): string | undefined {
	const st = (plan.states ?? []).find((s) => s.name?.toLowerCase() === actionProp.toLowerCase());
	return /shows\s+"(No [^"]+)"/i.exec(st?.shows ?? '')?.[1];
}

function isValidAllowedValues(v: unknown): v is UiFilterAllowedValues {
	if (v === '*') return true;
	if (Array.isArray(v)) return v.length > 0 && v.every((x) => typeof x === 'string' && x.trim().length > 0);
	if (v && typeof v === 'object' && 'notIn' in v) {
		const arr = (v as { notIn?: unknown }).notIn;
		return Array.isArray(arr) && arr.length > 0 && arr.every((x) => typeof x === 'string' && x.trim().length > 0);
	}
	return false;
}

/** Report local filter bindings that have no declared filterRule and no known fallback mapping. Never skip silently. */
export function planFilterRuleIssues(plan: FilterablePlanLike): string[] {
	const filterBindings = (plan.bindings ?? []).filter(isLocalFilterBinding);
	if (!filterBindings.length) return [];
	const declared = Array.isArray(plan.filterRules) ? plan.filterRules : [];
	const pageComp = filterBindings[0].component ?? '';
	const col = findPageCollection(plan, pageComp);
	const issues: string[] = [];
	for (const b of filterBindings) {
		const explicit = declared.find((r) => r.selector === b.selector || r.actionProp === b.prop);
		if (explicit) {
			if (!explicit.collectionProp || !explicit.matchField || !isValidAllowedValues(explicit.allowedValues)) {
				issues.push(`filter ${b.prop} (${b.selector}) has no allowed values`);
			}
			continue;
		}
		const fallback = fallbackAllowedValues(b.prop!);
		if (!col || !fallback) {
			issues.push(`filter ${b.prop} (${b.selector}) has no allowed values`);
		}
	}
	return issues;
}

/** Resolve declared filterRules or derive fallback rules for known ui-local filter actions. */
export function resolvePlanFilterRules(plan: FilterablePlanLike): UiFilterRule[] {
	const declared = Array.isArray(plan.filterRules) ? plan.filterRules : [];
	const filterBindings = (plan.bindings ?? []).filter(isLocalFilterBinding);
	if (!filterBindings.length) return [...declared];
	const pageComp = filterBindings[0].component ?? '';
	const col = findPageCollection(plan, pageComp);
	const resolved: UiFilterRule[] = [];
	const seenSelectors = new Set<string>();
	for (const r of declared) {
		resolved.push(r);
		seenSelectors.add(r.selector);
	}
	for (const b of filterBindings) {
		if (seenSelectors.has(b.selector!)) continue;
		const allowed = fallbackAllowedValues(b.prop!);
		if (!col || !allowed) continue;
		const emptyText = extractEmptyTextHint(plan, b.prop!);
		const isVaultInitial =
			/^(?:Hub)?Vault(?:Page)?$/i.test((plan.target ?? '').trim()) &&
			b.prop!.toLowerCase() === 'pending';
		resolved.push({
			selector: b.selector!,
			actionProp: b.prop!,
			collectionProp: col.collectionProp,
			matchField: col.matchField,
			allowedValues: allowed,
			...(emptyText ? { emptyText } : {}),
			...(isVaultInitial ? { initial: true } : {})
		});
		seenSelectors.add(b.selector!);
	}
	return resolved;
}

/** Order rules so every narrowing filter is clicked first and "All" ('*') is clicked last to prove reset. */
export function orderFilterRulesForSweep(rules: readonly UiFilterRule[]): UiFilterRule[] {
	const narrowing = rules.filter((r) => r.allowedValues !== '*');
	const reset = rules.filter((r) => r.allowedValues === '*');
	return [...narrowing, ...reset];
}

function rowMatchesRule(row: Record<string, unknown>, rule: UiFilterRule): boolean {
	if (rule.allowedValues === '*') return true;
	const raw = String(row[rule.matchField] ?? '').trim().toLowerCase();
	if (typeof rule.allowedValues === 'object' && 'notIn' in rule.allowedValues) {
		return !rule.allowedValues.notIn.some((v) => v.toLowerCase() === raw);
	}
	return rule.allowedValues.some((v) => v.toLowerCase() === raw);
}

/** Partition sample fixture rows into matching vs excluded for a single filter rule. */
export function evaluateFilterRule(rows: readonly Record<string, unknown>[], rule: UiFilterRule) {
	const matching: Record<string, unknown>[] = [];
	const excluded: Record<string, unknown>[] = [];
	for (const row of rows) {
		if (rowMatchesRule(row, rule)) matching.push(row);
		else excluded.push(row);
	}
	return { matching, excluded };
}

function rowVisibleLabel(row: Record<string, unknown>): string | undefined {
	for (const key of ['title', 'name', 'taskLabel', 'question', 'summary', 'label', 'id']) {
		const v = row[key];
		if (typeof v === 'string' && v.trim().length >= 3) return v.trim();
	}
	return undefined;
}

function formatAllowedValues(allowed: UiFilterAllowedValues): string {
	if (allowed === '*') return 'all rows';
	if (typeof allowed === 'object' && 'notIn' in allowed) {
		return `not in [${allowed.notIn.map((v) => `"${v}"`).join(', ')}]`;
	}
	return `in [${allowed.map((v) => `"${v}"`).join(', ')}]`;
}

/** Prompt section stating the exact filter -> allowed field values mapping to the builder. */
export function filterRulesPromptSection(plan: FilterablePlanLike): string {
	const rules = resolvePlanFilterRules(plan);
	if (!rules.length) return '';
	const lines = rules.map((r) => {
		const empty = r.emptyText ? ` (when 0 rows match, show "${r.emptyText}")` : '';
		return `- ${r.selector} (${r.actionProp}): filter "${r.collectionProp}" where row.${r.matchField} is ${formatAllowedValues(r.allowedValues)}${empty}`;
	});
	return [
		'Local filter contract (EVERY filter button MUST actually filter the rendered list rows — changing aria-pressed alone is rejected):',
		...lines,
		'- Compute a $derived filtered list from the active filter (or guard items inside {#each} with {#if}) and render the empty message when 0 rows match.'
	].join('\n');
}

/** Static code-part guard: refuse a page with local filter rules whose template renders the raw collection unfiltered. */
export function hollowFilterSourceIssues(source: string, path: string, plan: FilterablePlanLike): string[] {
	const rules = resolvePlanFilterRules(plan);
	const narrowing = rules.filter((r) => r.allowedValues !== '*');
	if (!narrowing.length) return [];
	const pageComp = (plan.bindings ?? []).find(isLocalFilterBinding)?.component;
	if (pageComp && pageComp !== path) return [];
	const collection = narrowing[0].collectionProp;
	const hasFilterCall = new RegExp(`\\b${collection}\\b[\\s\\S]{0,120}\\.filter\\s*\\(`).test(source);
	const rawEach = new RegExp(`\\{#each\\s+${collection}\\b[^}]*\\}([\\s\\S]*?)\\{\\/each\\}`).exec(source);
	if (hasFilterCall || Boolean(rawEach && /\{#if\b/.test(rawEach[1]))) return [];
	const mapping = narrowing.map((r) => `${r.actionProp}: ${r.matchField} ${formatAllowedValues(r.allowedValues)}`).join('; ');
	return [
		`${path} — Local filter buttons only toggle UI state without filtering "${collection}"; derive a filtered list using .filter(...) (or {#if} inside {#each}) matching [${mapping}] and render the empty message when 0 rows match.`
	];
}

/** Live rendered check after clicking a filter control: matching rows must appear, excluded rows must disappear, and empty text must show when 0 match. */
export function verifyRenderedFilterEffect(renderedText: string, rows: readonly Record<string, unknown>[], rule: UiFilterRule): string[] {
	const issues: string[] = [];
	const { matching, excluded } = evaluateFilterRule(rows, rule);
	const matchLabels = new Set(matching.map(rowVisibleLabel).filter((v): v is string => Boolean(v)));
	const lowerText = renderedText.toLowerCase();
	for (const label of matchLabels) {
		if (!renderedText.includes(label)) {
			issues.push(`Filter ${rule.selector} (${rule.actionProp}) hid matching row "${label}" (expected ${rule.matchField} ${formatAllowedValues(rule.allowedValues)}).`);
		}
	}
	for (const row of excluded) {
		const label = rowVisibleLabel(row);
		if (label && !matchLabels.has(label) && renderedText.includes(label)) {
			issues.push(`Filter ${rule.selector} (${rule.actionProp}) did not filter "${rule.collectionProp}": excluded row "${label}" (${rule.matchField}="${String(row[rule.matchField] ?? '')}") is still visible.`);
		}
	}
	if (matching.length === 0 && rule.emptyText && !lowerText.includes(rule.emptyText.toLowerCase())) {
		issues.push(`Filter ${rule.selector} (${rule.actionProp}) matched 0 rows in "${rule.collectionProp}" but empty message "${rule.emptyText}" is missing.`);
	}
	return issues;
}
