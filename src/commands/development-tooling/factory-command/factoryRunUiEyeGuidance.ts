import { slotMapPromptSection, type ComponentSlotMap } from './uiWiringSlotMap';

type PlanStateEntry = {
	name?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
};

function isNonPageComponentPath(component: string): boolean {
	return !component.includes('/pages/') && !/PageHeading\.svelte$/i.test(component);
}

/** Ensure non-page component slot maps never demand <h1> (contradicts the h2/h3 hard check). */
function normalizeNonPageHeadingSlots(slotMaps: ComponentSlotMap[] | undefined): ComponentSlotMap[] | undefined {
	if (!slotMaps?.length) return slotMaps;
	return slotMaps.map((sm) => {
		if (!isNonPageComponentPath(sm.component)) return sm;
		return {
			...sm,
			slots: sm.slots.map((slot) =>
				/\bh1\b/i.test(slot.selector)
					? { ...slot, selector: slot.selector.replace(/\bh1\b/gi, 'h2') }
					: slot
			)
		};
	});
}

function summarizeValue(v: unknown): string {
	if (v === null) return 'null';
	if (v === undefined) return 'undefined';
	if (typeof v === 'string') return JSON.stringify(v.slice(0, 60));
	if (typeof v === 'boolean' || typeof v === 'number') return String(v);
	if (Array.isArray(v)) return `array(${v.length})`;
	return 'object';
}

function isAbsentValue(v: unknown): boolean {
	return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Build a general per-state summary of filled vs absent fixtureProps so the judge does not demand inactive slots. */
export function buildStateFixtureJudgeSection(
	states: readonly PlanStateEntry[] | undefined,
	slotMaps: readonly ComponentSlotMap[] | undefined,
	reviewedState = 'populated'
): string {
	if (!states?.length) return '';
	const entry =
		states.find((s) => s.name === reviewedState && !s.notApplicable && s.fixtureProps) ??
		states.find((s) => s.name === 'populated' && !s.notApplicable && s.fixtureProps);
	if (!entry?.fixtureProps) return '';
	const lines: string[] = [
		`Captured state "${entry.name}" fixtureProps (evaluate ONLY what is active for these values):`
	];
	const absentKeys = new Set<string>();
	for (const [compPath, propsObj] of Object.entries(entry.fixtureProps)) {
		if (!propsObj || typeof propsObj !== 'object') continue;
		const compName = compPath.split('/').pop()?.replace(/\.svelte$/, '') ?? compPath;
		const filled: string[] = [];
		const absent: string[] = [];
		for (const [k, v] of Object.entries(propsObj)) {
			if (isAbsentValue(v)) {
				absent.push(`${k}=${summarizeValue(v)}`);
				absentKeys.add(k);
			} else {
				filled.push(`${k}=${summarizeValue(v)}`);
			}
		}
		lines.push(
			`- ${compName}: filled=[${filled.join(', ') || 'none'}]${absent.length ? `; absent/null=[${absent.join(', ')}]` : ''}.`
		);
	}
	if (entry.shows) lines.push(`- Planned "${entry.name}" shows: ${entry.shows}`);
	const absentSlots: string[] = [];
	for (const sm of slotMaps ?? []) {
		for (const slot of sm.slots) {
			if (slot.droppedReason || !slot.source) continue;
			const rootProp = slot.source.split('.')[0].split('[')[0].trim();
			if (absentKeys.has(rootProp)) {
				absentSlots.push(`${slot.selector} (source=${slot.source} is absent/null)`);
			}
		}
	}
	if (absentSlots.length) {
		lines.push(
			`- Absent/optional slots in "${entry.name}" (MUST NOT be demanded or reported as missing): ${absentSlots.join('; ')}.`
		);
	}
	lines.push(
		'State-fixture rule: evaluate ONLY slots and cards that are active for the captured state fixtureProps above. Optional slots whose source prop is null/undefined/empty, and conditional cards/buttons for inactive states (such as error/loading/offline cards or retry buttons when status="ready" and errorMessage=null), MUST NOT be demanded or reported as missing.'
	);
	return lines.join('\n');
}

export function buildEyeReviewGuidance(id: string, facts: Record<string, unknown>): string {
	if (id !== 'test-part-and-eye-review') return '';
	const approved = facts.approvedPlan as
		| { uiWiring?: { slotMaps?: ComponentSlotMap[]; states?: PlanStateEntry[] } }
		| undefined;
	const directSlotMaps = Array.isArray(facts['slot-maps'])
		? (facts['slot-maps'] as ComponentSlotMap[])
		: undefined;
	const rawSlotMaps = directSlotMaps?.length ? directSlotMaps : approved?.uiWiring?.slotMaps;
	const slotMaps = normalizeNonPageHeadingSlots(rawSlotMaps);
	const slots = slotMapPromptSection(slotMaps);
	const reviewedState =
		typeof facts.state === 'string' && facts.state.trim() ? facts.state.trim() : 'populated';
	const stateSection = buildStateFixtureJudgeSection(approved?.uiWiring?.states, slotMaps, reviewedState);
	const formRule =
		'Eye-review rule: compare visual form, layout, hierarchy, spacing, and slot placement with the approved design, NOT the exact sample titles or fixture text. ' +
		'Page outer inset rule: the app shell owns the page outer padding/inset (e.g. 28px 36px 56px); a page root MUST have padding: 0 and margin: 0, so NEVER fail a page for having 0 outer padding or sitting flush to the isolated viewport edge. ' +
		'Precedence rule: the Component Slot Map outranks the approved design picture. Any slot marked OMIT in the slot map was intentionally dropped by the plan and MUST NOT be demanded or reported as missing even if visible in the design picture; every non-OMIT mapped slot MUST be present ONLY when its state/source prop is active in the captured state fixtureProps. ' +
		'Non-page heading rule: non-page components (components outside /pages/, except PageHeading) MUST use <h2> or <h3> for headings, NEVER <h1>. ' +
		'Navigation link rule: navigation controls (Open task, Open project, View ..., etc.) MUST be rendered as <a> links, NEVER <button>; NEVER fail a card or page for rendering an <a> navigation link when a design mockup used <button>. ' +
		'Clipped text rule: text or code cut off at the edge without a visible way to scroll = finding (report as a structured visualFailure). ' +
		'Report EVERY visual fault as its own structured entry { selector, kind: "missing" | "wrong" | "layout" | "text", detail } in visualFailures (never combine two faults in one entry).';
	const coordinatorFindings =
		typeof facts._coordinatorFindings === 'string' && facts._coordinatorFindings.trim()
			? `Required by the coordinator (verify EVERY point below; fail with a structured visualFailure if any requirement is violated):\n${facts._coordinatorFindings.trim()}`
			: '';
	return [formRule, stateSection, slots, coordinatorFindings].filter(Boolean).join('\n') + (slots || stateSection || coordinatorFindings ? '\n' : '');
}
