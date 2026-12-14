import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';
import { normEyeText } from './factoryRunUiEyeText';

const STRESS_NAME = 'Alexandra Maximiliano-Vance';
const STRESS_HOST = 'Primary MacBook Pro';
const STRESS_TITLE =
	'Coordinate cross-workspace verification and release readiness across all active pipelines!';

function stressValueForKey(key: string, value: unknown): unknown {
	if (typeof value === 'string') {
		const k = key.toLowerCase();
		if (/(?:host|computer|machine|device|node)/.test(k)) return STRESS_HOST;
		if (/(?:title|tasklabel|question|summary|headline|subject)/.test(k)) return STRESS_TITLE;
		if (/(?:name|agent|author|assignee|owner|user|person)/.test(k)) return STRESS_NAME;
		return value;
	}
	if (Array.isArray(value)) return value.map((item) => stressValueForKey(key, item));
	if (value && typeof value === 'object') {
		const out: Record<string, unknown> = {};
		for (const [childKey, childVal] of Object.entries(value as Record<string, unknown>)) {
			out[childKey] = stressValueForKey(childKey, childVal);
		}
		return out;
	}
	return value;
}

/** Produce a long-value stress copy of populated card/page props (~28 char names, Primary MacBook Pro, 90 char titles). */
export function buildCardStressProps(props: Record<string, unknown>): Record<string, unknown> {
	return stressValueForKey('', props) as Record<string, unknown>;
}

/** Stress-pass hard check: checks ONLY overflow and text overlap (no judge, no count/section rules). */
export function auditStressOverflowIssues(snap: RenderedDomSnapshot): string[] {
	const issues: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	const overflowCard = snap.cards.find((c) => c.outsideControls.length > 0);
	if (overflowCard) {
		issues.push(
			`Stress sample overflow outside card inner edge at ${vp} (${overflowCard.outsideControls.slice(0, 3).join(', ')})`
		);
	}
	if (snap.clippedTexts.length) {
		const s = snap.clippedTexts[0];
		issues.push(`Stress sample text clipped at ${vp} ("${s.text.slice(0, 32)}", ${s.scrollW}px > ${s.clientW}px)`);
	}
	if (snap.overlappingTexts?.length) {
		const o = snap.overlappingTexts[0];
		issues.push(`Stress sample overlapping text at ${vp}: "${o.a.slice(0, 28)}" overlaps "${o.b.slice(0, 28)}"`);
	}
	if (snap.roundedBoxOverflows?.length) {
		const b = snap.roundedBoxOverflows[0];
		issues.push(`Stress sample text overflows rounded box ${b.el} at ${vp} ("${b.text.slice(0, 24)}")`);
	}
	return issues;
}

function emptyStateIssue(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (spec?.state !== 'empty' || snap.isShell || spec?.componentKind !== 'page') return [];
	if (snap.emptyStateBodyText === undefined) return [];
	const body = normEyeText(snap.emptyStateBodyText);
	const words = body.split(/\s+/).filter(Boolean);
	if (body.length >= 10 && words.length >= 2) return [];
	return [
		'Empty state shows no visible explanation sentence (render a visible message stating there is nothing yet)'
	];
}

export function auditPageStateAndSpacingIssues(
	snap: RenderedDomSnapshot,
	spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const issues: string[] = [];
	const hasAccessibleIconControl =
		spec?.componentKind !== 'page' &&
		Boolean(snap.visibleIconControls?.some((c) => c.width >= 44 && c.height >= 44 && c.label.trim().length >= 2));
	if (!snap.isShell && !hasAccessibleIconControl && normEyeText(snap.rootText).length < 2) {
		issues.push('Empty page or content area (no visible text rendered)');
	}
	issues.push(...emptyStateIssue(snap, spec));
	if (!snap.isShell && spec?.componentKind === 'page' && snap.viewport.width <= 800 && snap.asymmetricMargins?.length) {
		const m = snap.asymmetricMargins[0];
		issues.push(
			`Asymmetric page margins on ${m.el} at ${vp} (left=${m.leftMargin}px, right=${m.rightMargin}px, diff=${Math.abs(m.leftMargin - m.rightMargin)}px > 4px); keep left and right content margins balanced`
		);
	}
	const resolvedState = /^(?:sent|sentdirect|saved|submitted|done|complete|completed)$/i.test(
		(spec?.state ?? '').trim()
	);
	if (snap.busyIndicators?.length && (resolvedState || snap.hasSuccessNotice)) {
		const b = snap.busyIndicators[0];
		issues.push(
			`Busy indicator still visible after completion on ${b.el} at ${vp} ("${b.text.slice(0, 32)}"); end the busy state or hide/update the submit button once resolved`
		);
	}
	if (snap.tightFormSiblingGaps?.length) {
		const t = snap.tightFormSiblingGaps[0];
		issues.push(
			`Form/card sibling blocks touch or are too close (${t.prev} -> ${t.next}, gap=${t.gap}px < 12px) at ${vp}; add at least 12px vertical spacing between controls, strips, notices, and status text`
		);
	}
	return issues;
}
