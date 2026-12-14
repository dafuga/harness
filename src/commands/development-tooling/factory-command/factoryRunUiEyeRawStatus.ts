import { statusLabel } from '../../../../packages/reports/src/helpers/strings/humanize';
import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';

const STATUS_KEY_RE =
	/^(?:status|receiptState|deliveryState|taskStatus|runStatus|agentState|approvalStatus|requestStatus|reminderState|phase|verdict|source|state)$/i;
const RAW_STATUS_RE = /^(?:[a-z][a-z0-9-]{1,31}|[a-zA-Z0-9]+_[a-zA-Z0-9_]+)$/;
const EXPLORER_STATE_SPECS = new Set([
	'populated',
	'empty',
	'loading',
	'error',
	'plan-sheet',
	'disabled',
	'default',
	'pending-approval'
]);

/** Collect raw lowercase or underscore-delimited status values from sample fixtureProps. */
export function collectFixtureRawStatuses(
	value: unknown,
	out: { exact: Set<string>; byLower: Map<string, string> },
	parentKey?: string
): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) collectFixtureRawStatuses(item, out, parentKey);
		return;
	}
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (typeof v === 'string' && STATUS_KEY_RE.test(k) && RAW_STATUS_RE.test(v)) {
			const isExplorerStateSpec =
				k.toLowerCase() === 'state' &&
				(parentKey === 'preview' || parentKey === 'states' || EXPLORER_STATE_SPECS.has(v));
			if (!isExplorerStateSpec) {
				out.exact.add(v);
				out.byLower.set(v.toLowerCase(), v);
			}
		} else if (v && typeof v === 'object') {
			collectFixtureRawStatuses(v, out, k);
		}
	}
}

const STATUS_BADGE_EL_RE = /(?:status|pill|badge|chip|tag|state)/i;
const KNOWN_RAW_STATUS_WORDS = new Set([
	'online', 'offline', 'running', 'blocked', 'active', 'upcoming',
	'pending', 'approved', 'denied', 'expired', 'revoked', 'idle',
	'paused', 'queued', 'waiting', 'failed', 'error', 'done',
	'completed', 'cancelled', 'canceled', 'unknown', 'in_progress', 'in-progress'
]);

/** Hard eye-check: refuse visible label/pill text equal to a raw lowercase or underscore status value. */
export function auditRawStatusLabelIssues(
	snap: RenderedDomSnapshot,
	spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	if (!snap.statusLabelLeaves?.length) return [];
	const raw = { exact: new Set<string>(), byLower: new Map<string, string>() };
	if (spec?.fixtureProps) collectFixtureRawStatuses(spec.fixtureProps, raw);
	const issues: string[] = [];
	const seen = new Set<string>();
	for (const leaf of snap.statusLabelLeaves) {
		const text = leaf.text.trim();
		if (!text || /\s/.test(text) || seen.has(text)) continue;
		const isRawLower = raw.exact.has(text) && text === text.toLowerCase();
		const isRawUnderscore = text.includes('_') && raw.byLower.has(text.toLowerCase());
		const isKnownRawBadge =
			STATUS_BADGE_EL_RE.test(leaf.el) &&
			KNOWN_RAW_STATUS_WORDS.has(text) &&
			text === text.toLowerCase();
		if (!isRawLower && !isRawUnderscore && !isKnownRawBadge) continue;
		seen.add(text);
		issues.push(
			`Raw status word "${text}" rendered on ${leaf.el} at ${vp}; format status labels through statusLabel() from '$reports/helpers/strings/humanize' (expected "${statusLabel(text)}")`
		);
		if (issues.length >= 4) break;
	}
	return issues;
}

const PLACEHOLDER_DESCRIPTION_WORDS = new Set([
	'project initials',
	'initials',
	'image',
	'avatar',
	'title here',
	'placeholder',
	'card title',
	'sample text',
	'description here',
	'text here',
	'heading',
	'subtitle',
	'caption',
	'thumbnail',
	'icon'
]);
const LOREM_RE = /^lorem\b/i;

/** Named exceptions where a real UI label intentionally reads one of the words above (th/dt/label are already excluded). */
export const PLACEHOLDER_TEXT_LABEL_EXCEPTIONS: ReadonlyArray<{ selectorPattern: RegExp; text: string }> = [];

function isExemptPlaceholderLabel(el: string, lowerText: string): boolean {
	return PLACEHOLDER_TEXT_LABEL_EXCEPTIONS.some(
		(ex) => ex.text === lowerText && ex.selectorPattern.test(el)
	);
}

/** Hard eye-check: refuse literal placeholder descriptions ("Project initials", "Image", "Avatar", "Title here", "Lorem ..."). */
export function auditPlaceholderTextIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	const leaves = snap.placeholderTextLeaves ?? [];
	if (!leaves.length) return [];
	const issues: string[] = [];
	const seen = new Set<string>();
	for (const leaf of leaves) {
		const text = leaf.text.trim();
		const lower = text.toLowerCase();
		if (!text || seen.has(lower)) continue;
		const isMatch = PLACEHOLDER_DESCRIPTION_WORDS.has(lower) || LOREM_RE.test(text);
		if (!isMatch || isExemptPlaceholderLabel(leaf.el, lower)) continue;
		seen.add(lower);
		issues.push(
			`Placeholder description text "${text}" rendered on ${leaf.el} at ${vp}; render the real bound value or derived content instead of a literal placeholder description`
		);
		if (issues.length >= 4) break;
	}
	return issues;
}
