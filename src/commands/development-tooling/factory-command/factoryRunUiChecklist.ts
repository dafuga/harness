import { z } from 'zod';
import { modelError } from './factoryRunOutput';
import { reviewedVisualCatalog, type ReviewedVisualEntry } from './factoryUiVisualCatalog';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.object({
	item: z.string().min(1),
	name: z.string().min(1),
	planCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	planSha256: digest,
	sheetSha256: digest,
	responsiveSheetSha256: digest
});
const judge = z.object({
	part: z.string().min(1),
	target: z.string().min(1),
	planSha256: digest.optional()
});

function invalid(): never {
	throw modelError(
		'E_UI_VISUAL_CHECKLIST',
		'Reviewed design identity or part does not match the pinned checklist.'
	);
}

/** Called only with the verified design. A registered plan must match all six pins. */
export function reviewedVisualEntry(design: unknown): ReviewedVisualEntry | undefined {
	const pin = identity.pick({ planSha256: true }).safeParse(design);
	if (!pin.success) return undefined;
	const matches = reviewedVisualCatalog.filter((entry) => entry.planSha256 === pin.data.planSha256);
	if (!matches.length) return undefined;
	const parsed = identity.safeParse(design);
	if (matches.length !== 1 || !parsed.success) invalid();
	const entry = matches[0];
	for (const key of identity.keyof().options) if (entry[key] !== parsed.data[key]) invalid();
	return entry;
}

export const checklistKey = 'visual checklist';

// A wave may contain only part of the design. Select by both identifiers and
// project only the review text. Theme belongs to the tester, never the model.
export function visualChecklist(design: unknown, judgeRows: unknown) {
	const entry = reviewedVisualEntry(design);
	if (!entry) return {};
	const parsed = z.array(judge).min(1).max(100).safeParse(judgeRows);
	if (!parsed.success) invalid();
	const seen = new Set<string>();
	const rows = parsed.data.map(({ part, target, planSha256 }) => {
		if (planSha256 !== undefined && planSha256 !== entry.planSha256) invalid();
		const matches = entry.rows.filter((row) => row.part === part && row.target === target);
		if (matches.length !== 1 || seen.has(part)) invalid();
		seen.add(part);
		const { componentChecks, appChecks } = matches[0];
		return { part, target, componentChecks: [...componentChecks], appChecks: [...appChecks] };
	});
	return { [checklistKey]: { scope: 'isolated component', appAcceptance: 'unobserved', rows } };
}

export const checklistCodePrompt = [
	'Implement componentChecks for each exact visual checklist part and target. Use the approved identity rows, icons, inline label and count hierarchy, spacing, typography and background. Keep zero counts visible wherever required. Read real values from the declared props.',
	'Treat appChecks as requirements for assembled app verification. Respect ownership even when an artboard shows a full page. Do not duplicate a shell title or h1, scope switch, navigation or dock. Never hide a required shell control or replace it with an inert copy.'
].join(' ');

export const checklistEyePrompt = [
	'Check componentChecks for each exact part, target and supplied width. Reject missing or reordered identity labels and icons, detached counts, hidden required zero values, wrong spacing, default serif text, wrong backgrounds and duplicate shell controls. Judge only applicable requirements. Inspect code for conditional omissions without claiming an unpictured state was observed.',
	'An isolated tester pass covers only the rendered component. Keep appChecks unobserved. Never mark shell controls or app acceptance passed from component screenshots, source code, fixtures or reference sheets. A shell-owned control absent from an isolated capture requires a separate app check. Report that boundary in the existing result notes. Do not claim interactions or the assembled page passed.'
].join(' ');
