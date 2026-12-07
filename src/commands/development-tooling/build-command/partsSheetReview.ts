// @harness-uid u_kw7hf3onif
import { access, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { proposeDesignPlan } from './designPlanProposal';
import { isListPartName, listSingleChildSheetFindings } from './listPartCrop';
import { renderPartsSheet } from './planReviewSheet';
import type { SheetPart } from './planReviewSheet.types';
import type { Session } from './designPlanProposal.types';
import { isWrapperFrame } from './wrapperFrameCrop';

const findingSchema = z.strictObject({
	category: z.enum(['duplicate-crop', 'part-type', 'design-rule']),
	parts: z.array(z.string()),
	reason: z.string().min(4)
});

const sheetReviewSchema = z.strictObject({
	passed: z.boolean(),
	findings: z.array(findingSchema)
});

export type PartsSheetReview = z.infer<typeof sheetReviewSchema>;

const sheetReviewPrompt = [
	'You are auditing a build plan parts sheet PNG before it goes to human review. Inspect EVERY tile on the sheet together with the part metadata below.',
	'Check all three defect classes and report ANY hit in findings (set passed: false if findings is non-empty):',
	'(a) duplicate-crop: ONLY when two parts (page part vs shared, or same group) represent the SAME whole element/container (or nearly identical crop), a page part is a smaller slice of a larger shared list/container (for example a page Work list showing 5 rows of a shared ItemList showing 11 rows), a shared list/collection part (such as ItemList, Item list, Task list, or Card grid) crops a single repeated child card/row instead of the list container with all its repeated children (for example Item list showing one card when Card frame or Project list already covers that card or its container), or the same single row/card appears in two visual states such as selected/hover/disabled/needs-you (for example single-use Capacity status == Card frame, Login card == Detail card, or SessionCard selected row vs Agent roster button normal row). DO NOT flag legitimate parent-section composition where a larger page part contains a smaller shared child component or repeated child row/card/badge/icon (for example a 6-row Agent roster page section containing a 1-row SessionCard, a Logo and title header section containing a PageHeaderMark logo icon, or a section containing a shared Button or StatusBadge), and DO NOT flag a shared wrapper frame (such as CardFrame or Card frame) sharing a representative crop of a part it wraps when either its usedBy lists 2+ distinct page sections or it wraps a shared composite component (such as ProjectCard) listed in its usedBy.',
	'(b) part-type: any part whose type, name, or design library match does not match the UI element shown (for example a segmented toggle planned as TextButton or split into StatusFilterChip + a new tab part, or a neutral pill variant planned as a new DayChip instead of StatusBadge).',
	'(c) design-rule: any design-patterns copy violation visible in the rendered text (rule 5: past-due items must read "Due now", never "overdue Nh" such as "overdue 20m"). DO NOT flag layout or rule-7 multi-column tile findings here: this parts sheet comes from an already-approved design, page parts always have match: null, and master-detail sidebars, roster columns, and stacked row lists are checked at design time rather than rejected during plan parts-sheet review.'
].join('\n');

interface PlanForSheet {
	main: { name: string; description: string; image: string }[];
	shared: {
		name: string;
		description: string;
		usedBy?: string[];
		decision?: string;
		designMatch: string | null;
		image: string;
	}[];
	layout?: { name: string; description: string; decision?: string; image: string }[];
}

interface WrapperPlan {
	main: { name?: string; image?: string }[];
	shared: { name?: string; image?: string; usedBy?: string[]; designMatch?: string | null }[];
}

function isLegitimateWrapperFinding(
	finding: z.infer<typeof findingSchema>,
	plan: WrapperPlan | undefined
): boolean {
	if (!plan || finding.category !== 'duplicate-crop' || finding.parts.length !== 2) return false;
	const mainNames = new Set(plan.main.slice(1).map((m) => m.name ?? m.image ?? ''));
	const sharedByName = new Map(plan.shared.map((s) => [s.name ?? s.image ?? '', s]));
	const [a, b] = finding.parts;
	const wrapsTarget = (targetName: string, wrapperName: string) => {
		const target = sharedByName.get(targetName);
		if (isListPartName(targetName) || isListPartName(target?.designMatch)) return false;
		const wrapper = sharedByName.get(wrapperName);
		if (!wrapper || !isWrapperFrame(wrapperName) || !wrapper.usedBy?.includes(targetName))
			return false;
		return (mainNames.has(targetName) && wrapper.usedBy.length > 1) || Boolean(target);
	};
	return wrapsTarget(a, b) || wrapsTarget(b, a);
}

function mergeListFindings(
	findings: z.infer<typeof findingSchema>[],
	extra: z.infer<typeof findingSchema>[]
) {
	const seen = new Set(findings.filter((f) => f.category === 'duplicate-crop').flatMap((f) => f.parts));
	return [...findings, ...extra.filter((f) => !seen.has(f.parts[0] ?? ''))];
}

function normalizeSheetAction(decision: string | undefined): SheetPart['action'] {
	const normalized = decision?.trim().toLowerCase();
	if (normalized === 'adapt' || normalized === 'extend') return 'adapt';
	if (
		normalized === 'reuse' ||
		normalized === 'reuse-planned' ||
		normalized === 'reuse-existing' ||
		normalized === 'keep'
	) {
		return 'reuse';
	}
	return 'NEW';
}

async function buildSheetParts(run: string, plan: PlanForSheet) {
	const entries: {
		name: string;
		file: string;
		group: SheetPart['group'];
		action: SheetPart['action'];
		match?: string;
		usedBy?: string[];
	}[] = [
		...plan.main.slice(1).map((m) => ({
			name: m.name,
			file: m.image,
			group: 'page part' as const,
			action: 'NEW' as const
		})),
		...plan.shared.map((s) => ({
			name: s.name,
			file: s.image,
			group: 'shared' as const,
			action: normalizeSheetAction(s.decision),
			...(s.designMatch ? { match: s.designMatch } : {}),
			...(s.usedBy?.length ? { usedBy: s.usedBy } : {})
		})),
		...(plan.layout ?? []).map((l) => ({
			name: l.name,
			file: l.image,
			group: 'layout' as const,
			action: normalizeSheetAction(l.decision)
		}))
	];
	const parts: SheetPart[] = [];
	const summary: {
		name: string;
		group: SheetPart['group'];
		action: SheetPart['action'];
		match: string | null;
		usedBy?: string[];
	}[] = [];
	for (const entry of entries) {
		const crop = await readFile(join(run, entry.file)).catch(() => undefined);
		if (!crop) continue;
		parts.push({ name: entry.name, group: entry.group, action: entry.action, crop });
		summary.push({
			name: entry.name,
			group: entry.group,
			action: entry.action,
			match: entry.match ?? null,
			...(entry.usedBy?.length ? { usedBy: entry.usedBy } : {})
		});
	}
	return { parts, summary };
}

async function hasRecordedSheetReply(repliesDir: string | undefined): Promise<boolean> {
	if (!repliesDir) return true;
	return access(join(repliesDir, 'step-parts-sheet-review-1.json')).then(
		() => true,
		() => false
	);
}

/** Runs the final Haiku vision audit over the rendered parts sheet PNG and writes parts-sheet-review.json. */
export async function runPartsSheetReview(
	run: string,
	pageName: string,
	session: Session,
	plan: PlanForSheet
): Promise<PartsSheetReview | undefined> {
	const { parts, summary } = await buildSheetParts(run, plan);
	const sheet = renderPartsSheet(pageName, parts);
	if (!sheet) return undefined;
	await writeFile(join(run, 'parts-sheet.png'), sheet);
	if (!(await hasRecordedSheetReply(session.input.replies))) return undefined;
	const rawVerdict = await proposeDesignPlan(
		session,
		{
			stage: 'parts-sheet-review',
			rung: 0,
			schema: sheetReviewSchema,
			images: [sheet],
			prompt: [sheetReviewPrompt, 'Parts: ' + JSON.stringify(summary)].join('\n')
		},
		() => {}
	);
	const filtered = rawVerdict.findings.filter((f) => !isLegitimateWrapperFinding(f, plan));
	const findings = mergeListFindings(filtered, await listSingleChildSheetFindings(run, plan));
	const verdict: PartsSheetReview = {
		passed: findings.length === 0 && (rawVerdict.findings.length > 0 || rawVerdict.passed),
		findings
	};
	await writeFile(join(run, 'parts-sheet-review.json'), JSON.stringify(verdict, null, 2) + '\n');
	return verdict;
}

/** Reads parts-sheet-review.json (if present) and returns a self-check fault on any reported finding. */
export async function partsSheetReviewFault(
	run: string,
	plan?: WrapperPlan
): Promise<string | undefined> {
	const text = await readFile(join(run, 'parts-sheet-review.json'), 'utf8').catch(() => undefined);
	if (!text) return undefined;
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return 'Invalid parts-sheet-review.json receipt.';
	}
	const parsed = sheetReviewSchema.safeParse(raw);
	if (!parsed.success) return 'Invalid parts-sheet-review.json receipt.';
	const filtered = parsed.data.findings.filter((f) => !isLegitimateWrapperFinding(f, plan));
	const findings = mergeListFindings(filtered, await listSingleChildSheetFindings(run, plan));
	if (findings.length === 0 && (parsed.data.passed || parsed.data.findings.length > 0))
		return undefined;
	const first = findings[0];
	if (!first) return 'Parts-sheet vision review failed without findings.';
	const names = first.parts.length ? ` (${first.parts.join(', ')})` : '';
	return `Parts-sheet vision review failed [${first.category}]${names}: ${first.reason}`;
}
