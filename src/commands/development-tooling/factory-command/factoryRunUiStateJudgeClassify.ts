import type { StateJudgeDuplicateAlias } from './factoryRunUiStateJudge.types';

export type PlanStateWithReach = {
	name?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: {
		clicks?: unknown[];
		action?: { prop?: string };
		actions?: Array<{ prop?: string }>;
		expectClosedAfter?: string[];
	};
};

export type StateParityKind = 'expected-same' | 'plan-fault' | 'builder-fault';

export type StateParityClassification = {
	kind: StateParityKind;
	reason: string;
};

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
	states: readonly PlanStateWithReach[] | undefined
): StateParityClassification {
	const entry = states?.find((s) => s.name === alias.state);
	const peerStateName = alias.identicalTo.split('/')[1];
	const peerEntry = peerStateName ? states?.find((s) => s.name === peerStateName) : undefined;
	const expectedSame =
		isHostOwnedCloseOrExpectedReturn(entry, alias.identicalTo) ??
		isHostOwnedCloseOrExpectedReturn(peerEntry, `${alias.part}/${alias.state}/${alias.viewport}`);
	if (expectedSame) return { kind: 'expected-same', reason: expectedSame };
	const planFault =
		detectMissingStateSignalPlanFault(entry) ?? detectMissingStateSignalPlanFault(peerEntry);
	if (planFault) return { kind: 'plan-fault', reason: planFault };
	return {
		kind: 'builder-fault',
		reason: `props/clicks differ from ${alias.identicalTo}, yet rendered pixels are identical`
	};
}
