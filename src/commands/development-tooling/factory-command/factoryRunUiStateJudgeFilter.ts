import { matchFilterRuleForState } from './factoryRunUiFilterSweep';
import type { UiFilterRule } from './uiWiringFilterRules';

const FILTER_INIT_KEYS = new Set(['initialstatus', 'initialfilter', 'activefilter']);
const INVISIBLE_META_RE = /^(?:updatedat|syncedat|createdat|id|[a-z][a-z0-9]*id)$/i;

type StateLike = {
	name?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: {
		clicks?: readonly { selector?: string }[];
		steps?: readonly { click?: string }[];
	};
};

function primaryPageProps(
	fixtureProps: Record<string, Record<string, unknown>> | undefined
): Record<string, unknown> | undefined {
	if (!fixtureProps) return undefined;
	const entries = Object.entries(fixtureProps);
	const page = entries.find(([k]) => /\/pages\//i.test(k)) ?? entries[0];
	return page?.[1];
}

function stripFilterInitAndMeta(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(stripFilterInitAndMeta);
	if (!value || typeof value !== 'object') return value;
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) {
		if (FILTER_INIT_KEYS.has(k.toLowerCase()) || INVISIBLE_META_RE.test(k)) continue;
		out[k] = stripFilterInitAndMeta(v);
	}
	return out;
}

function effectiveFilterKey(
	filterRules: readonly UiFilterRule[],
	state: StateLike
): { key: string; label: string } | undefined {
	try {
		const matched = matchFilterRuleForState(filterRules, state.reach, primaryPageProps(state.fixtureProps));
		if (!matched || matched.allowedValues === '*') return { key: '*', label: 'All (*)' };
		return { key: matched.selector, label: matched.selector };
	} catch {
		return undefined;
	}
}

/** Detect kind (a) expected-same when two states have the same data and resolve to the same active filter rule. */
export function detectSameActiveFilterExpectedSame(
	entry: StateLike | undefined,
	peerEntry: StateLike | undefined,
	filterRules: readonly UiFilterRule[] | undefined
): string | undefined {
	if (!entry || !peerEntry || !filterRules?.length) return undefined;
	if (entry.notApplicable || peerEntry.notApplicable) return undefined;
	if (!entry.fixtureProps || !peerEntry.fixtureProps) return undefined;
	const aFilter = effectiveFilterKey(filterRules, entry);
	const bFilter = effectiveFilterKey(filterRules, peerEntry);
	if (!aFilter || !bFilter || aFilter.key !== bFilter.key) return undefined;
	const aData = JSON.stringify(stripFilterInitAndMeta(entry.fixtureProps));
	const bData = JSON.stringify(stripFilterInitAndMeta(peerEntry.fixtureProps));
	if (aData !== bData) return undefined;
	return `same data and same active filter (${aFilter.label})`;
}
