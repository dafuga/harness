import type { StateJudgeDuplicateAlias } from './factoryRunUiStateJudge.types';
import { detectSameActiveFilterExpectedSame } from './factoryRunUiStateJudgeFilter';
import type { UiFilterRule } from './uiWiringFilterRules';
import type { ComponentSlotMap } from './uiWiringSlotMap';

export type PlanStateWithReach = {
	name?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: {
		clicks?: Array<{ selector?: string }>;
		steps?: Array<{ click?: string }>;
		action?: { prop?: string };
		actions?: Array<{ prop?: string }>;
		expectClosedAfter?: string[];
	};
};

export type ClassifyDuplicateContext = {
	renderedText?: string;
	slotMaps?: readonly ComponentSlotMap[];
	filterRules?: readonly UiFilterRule[];
};

export type StateParityKind = 'expected-same' | 'plan-fault' | 'builder-fault';

export type StateParityClassification = {
	kind: StateParityKind;
	reason: string;
};

const METADATA_TIME_KEY_RE = /^(?:updatedAt|syncedAt|createdAt)$/i;
const METADATA_ID_KEY_RE = /^(?:id|[a-z][A-Za-z0-9]*Id)$/i;

type PropLeafDiff = { path: string; key: string; aVal: unknown; bVal: unknown };

function diffPropLeaves(a: unknown, b: unknown, path: string, out: PropLeafDiff[]): void {
	if (Object.is(a, b)) return;
	const key = path.split('.').pop()?.replace(/\[\d+\]$/, '') ?? '';
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) {
			out.push({ path, key, aVal: a, bVal: b });
			return;
		}
		for (let i = 0; i < a.length; i++) diffPropLeaves(a[i], b[i], `${path}[${i}]`, out);
		return;
	}
	if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
		const aObj = a as Record<string, unknown>;
		const bObj = b as Record<string, unknown>;
		const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
		for (const k of keys) diffPropLeaves(aObj[k], bObj[k], path ? `${path}.${k}` : k, out);
		return;
	}
	out.push({ path, key, aVal: a, bVal: b });
}

function isMetadataVisible(
	diff: PropLeafDiff,
	visibilityText: string,
	slotSources: readonly string[]
): boolean {
	const keyLower = diff.key.toLowerCase();
	if (slotSources.some((src) => src === keyLower || src.endsWith(`.${keyLower}`))) return true;
	if (visibilityText.includes(keyLower)) return true;
	if (METADATA_TIME_KEY_RE.test(diff.key)) {
		const stem = keyLower.replace(/at$/, '');
		if (new RegExp(`\\b${stem}\\b`, 'i').test(visibilityText)) return true;
	}
	for (const val of [diff.aVal, diff.bVal]) {
		if ((typeof val === 'string' || typeof val === 'number') && String(val).trim().length >= 3) {
			if (visibilityText.includes(String(val).trim().toLowerCase())) return true;
		}
	}
	return false;
}

/** Detect kind (b) when two non-reach states have identical props or differ only in non-visible timestamp/id fields. */
export function detectInvisibleOnlyPropDiffPlanFault(
	entry: PlanStateWithReach | undefined,
	peerEntry: PlanStateWithReach | undefined,
	peerLabel: string,
	ctx?: ClassifyDuplicateContext
): string | undefined {
	if (!entry || !peerEntry || entry.notApplicable || peerEntry.notApplicable) return undefined;
	if (entry.reach || peerEntry.reach || !entry.fixtureProps || !peerEntry.fixtureProps) return undefined;
	const diffs: PropLeafDiff[] = [];
	diffPropLeaves(entry.fixtureProps, peerEntry.fixtureProps, '', diffs);
	if (diffs.length === 0) return `fixtureProps are identical to ${peerLabel} with no reach step`;
	const visibilityText = [entry.shows, peerEntry.shows, ctx?.renderedText].filter(Boolean).join('\n').toLowerCase();
	const slotSources = (ctx?.slotMaps ?? [])
		.flatMap((m) => m.slots ?? [])
		.map((s) => (s.source ?? '').trim().toLowerCase())
		.filter(Boolean);
	for (const d of diffs) {
		const isMeta = METADATA_TIME_KEY_RE.test(d.key) || METADATA_ID_KEY_RE.test(d.key);
		if (!isMeta || isMetadataVisible(d, visibilityText, slotSources)) return undefined;
	}
	const displayFields = [
		...new Set(diffs.map((d) => d.path.replace(/^[^.]+\.(svelte|ts)\./i, '') || d.key))
	];
	return `fixtureProps differ from ${peerLabel} only in non-visible fields (${displayFields.join(', ')}) with no reach step`;
}

function flattenProps(fixtureProps?: Record<string, Record<string, unknown>>): Array<[string, unknown]> {
	const out: Array<[string, unknown]> = [];
	if (!fixtureProps) return out;
	const walk = (v: unknown) => {
		if (!v || typeof v !== 'object') return;
		if (Array.isArray(v)) {
			for (const item of v) walk(item);
			return;
		}
		for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
			out.push([k, val]);
			if (val && typeof val === 'object') walk(val);
		}
	};
	for (const props of Object.values(fixtureProps)) walk(props);
	return out;
}

/** Detect kind (b): plan expects a distinct error/loading/offline/disabled state, but fixtureProps carry no prop signal for it. */
export function detectMissingStateSignalPlanFault(entry: PlanStateWithReach | undefined): string | undefined {
	if (!entry || entry.notApplicable || !entry.fixtureProps || entry.reach) return undefined;
	const lower = (entry.name ?? '').trim().toLowerCase();
	const flat = flattenProps(entry.fixtureProps);
	if (lower === 'error' || lower === 'failed') {
		const hasErr = flat.some(
			([k, v]) => /(?:error|err|fail|fault|problem)/i.test(k) && v !== null && v !== undefined && v !== false && v !== ''
		);
		const hasStatus = flat.some(
			([k, v]) => /^(?:status|state|phase|loadState)$/i.test(k) && typeof v === 'string' && /error|fail/i.test(v)
		);
		if (!hasErr && !hasStatus) return 'fixtureProps has no error/errorMessage/status=error prop';
	} else if (lower === 'loading') {
		const hasLoad = flat.some(([k, v]) => /(?:load|fetching|busy|skeleton)/i.test(k) && v === true);
		const hasStatus = flat.some(
			([k, v]) => /^(?:status|state|phase|loadState)$/i.test(k) && typeof v === 'string' && /load|pending|busy/i.test(v)
		);
		if (!hasLoad && !hasStatus) return 'fixtureProps has no loading=true/status=loading prop';
	} else if (lower === 'offline') {
		const hasOff = flat.some(
			([k, v]) =>
				(/offline/i.test(k) && v === true) ||
				(/online/i.test(k) && v === false) ||
				(/^(?:status|state)$/i.test(k) && typeof v === 'string' && /offline/i.test(v))
		);
		if (!hasOff) return 'fixtureProps has no offline=true/online=false/status=offline prop';
	}
	return undefined;
}

/** Detect kind (a): host-owned close callback (component only calls close prop) or expected return to base state. */
export function isHostOwnedCloseOrExpectedReturn(
	entry: PlanStateWithReach | undefined,
	identicalTo?: string
): string | undefined {
	if (!entry) return undefined;
	const lower = (entry.name ?? '').trim().toLowerCase();
	const reach = entry.reach;
	if (lower === 'escapecloses' || lower === 'close') {
		const callsCloseProp =
			(reach?.action?.prop && /close|cancel/i.test(reach.action.prop)) ||
			(reach?.actions ?? []).some((a) => a.prop && /close|cancel/i.test(a.prop));
		if (callsCloseProp && !reach?.expectClosedAfter?.length) {
			return 'host-owned close: component only invokes external close() callback and stays mounted in isolation';
		}
		if (identicalTo && /\/closed\//i.test(identicalTo)) {
			return 'expected return to closed state after Escape';
		}
	}
	if (lower === 'reset' && identicalTo && /\/open\//i.test(identicalTo)) {
		return 'expected return to open state after Reset';
	}
	return undefined;
}

/** Classify a duplicate-screenshot alias or state into (a) expected-same, (b) plan-fault, or (c) builder-fault (order-independent). */
export function classifyDuplicateAlias(
	alias: StateJudgeDuplicateAlias,
	states: readonly PlanStateWithReach[] | undefined,
	ctx?: ClassifyDuplicateContext
): StateParityClassification {
	const entry = states?.find((s) => s.name === alias.state);
	const peerStateName = alias.identicalTo.split('/')[1];
	const peerEntry = peerStateName ? states?.find((s) => s.name === peerStateName) : undefined;
	const expectedSame =
		isHostOwnedCloseOrExpectedReturn(entry, alias.identicalTo) ??
		isHostOwnedCloseOrExpectedReturn(peerEntry, `${alias.part}/${alias.state}/${alias.viewport}`) ??
		detectSameActiveFilterExpectedSame(entry, peerEntry, ctx?.filterRules);
	if (expectedSame) return { kind: 'expected-same', reason: expectedSame };
	const normShows = (s?: string) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
	const aShows = normShows(entry?.shows);
	const bShows = normShows(peerEntry?.shows);
	const sameShowsFault =
		aShows && bShows && aShows === bShows
			? `plan "shows" is identical to ${alias.identicalTo}; cannot require distinct visuals`
			: undefined;
	const planFault =
		detectMissingStateSignalPlanFault(entry) ??
		detectMissingStateSignalPlanFault(peerEntry) ??
		detectInvisibleOnlyPropDiffPlanFault(entry, peerEntry, alias.identicalTo, ctx) ??
		sameShowsFault;
	if (planFault) return { kind: 'plan-fault', reason: planFault };
	return {
		kind: 'builder-fault',
		reason: `props/clicks differ from ${alias.identicalTo}, yet rendered pixels are identical`
	};
}
