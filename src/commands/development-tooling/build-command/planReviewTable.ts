// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import type { PlanMark, PlanMarks } from './componentRegistry.types';
import type {
	PlanColourRole,
	PlanColourRoles,
	PlanPartAction,
	PlanPartGroup,
	PlanReviewEntry,
	PlanReviewTable,
	ReviewablePlan,
	ReviewPart
} from './planReviewTable.types';

/** File name of the combined parts sheet attached as the first image of every plan review gate. */
export const partsSheetImage = 'parts-sheet.png';

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** Pure: whether the plan reuses, adapts, or creates a part as NEW. */
function partAction(part: ReviewPart, mark: PlanMark | undefined): PlanPartAction {
	const decision = part.decision?.trim().toLowerCase();
	if (decision === 'adapt' || decision === 'extend') return 'adapt';
	if (mark?.mark === 'reuse-existing' || mark?.mark === 'reuse-planned') return 'reuse';
	if (decision === 'reuse' || decision === 'keep') return 'reuse';
	return 'NEW';
}

function reuseText(mark: PlanMark | undefined) {
	if (!mark) return 'reuse';
	const by =
		mark.mark === 'reuse-planned' ? `planned by ${mark.owner ?? 'another page'}` : 'existing';
	return `Reuse ${mark.component ?? ''} (${by})`.replace(/\s+/g, ' ');
}

function newText(mark: PlanMark | undefined) {
	if (mark?.mark === 'new-shared') return `NEW shared ${mark.component ?? ''}`.trim();
	return mark?.mark === 'page-specific' ? 'NEW (this page only)' : 'NEW';
}

/** Pure: what the plan says the build does with a part, in a few words. */
function reuseLabel(mark: PlanMark | undefined, action: PlanPartAction) {
	if (action === 'adapt') return mark?.component ? `adapt ${mark.component}` : 'adapt';
	return action === 'reuse' ? reuseText(mark) : newText(mark);
}

const sizeLabel = (variants?: ReviewPart['sizeVariants']) =>
	variants?.length
		? ` (size variant${variants.length > 1 ? 's' : ''}: ${variants.map((v) => v.size).join(', ')})`
		: '';

const styleLabel = (variants?: ReviewPart['styleVariants']) =>
	variants?.length
		? ` (style variant${variants.length > 1 ? 's' : ''}: ${variants.map((v) => (v.label ? `${v.label} [${v.style}]` : v.style)).join(', ')})`
		: '';

/** Pure: a crop's file name, which also keys its picture in the review document. */
const crop = (part: ReviewPart) => (part.image ? part.image.split('/').at(-1)! : undefined);

/** Pure: all plan parts in canonical review order `page -> shared -> layout`. */
export function planReviewEntries(plan: ReviewablePlan, marks?: PlanMarks): PlanReviewEntry[] {
	const by = new Map((marks?.marks ?? []).map((row) => [row.part, row]));
	const grouped: { part: ReviewPart; group: PlanPartGroup }[] = [
		...plan.main.map((part) => ({ part, group: 'page part' as const })),
		...plan.shared.map((part) => ({ part, group: 'shared' as const })),
		...(plan.layout ?? []).map((part) => ({ part, group: 'layout' as const }))
	];
	return grouped.map(({ part, group }) => {
		const mark = by.get(part.name);
		const action = partAction(part, mark);
		return {
			part,
			group,
			action,
			reuseLabel: reuseLabel(mark, action),
			image: crop(part)
		};
	});
}

function colourRolesSection(colourRoles?: PlanColourRoles) {
	if (!colourRoles) return [];
	if ('error' in colourRoles)
		return ['', '## New colour roles', '', `Not read: ${cell(colourRoles.error)}`];
	if (!colourRoles.roles.length) return ['', '## New colour roles', '', 'None.'];
	const row = (role: PlanColourRole) => {
		const near = role.nearest ? `${cell(role.nearest.token)} (${hex(role.nearest.colour)})` : '—';
		const parts = role.parts.map(cell).join(', ') || '—';
		return `| ${cell(role.use)} | ${hex(role.colour)} | ${cell(role.design ?? '—')} | ${near} | ${parts} |`;
	};
	return [
		'',
		'## New colour roles',
		'',
		'| Use | Colour | Design token | Nearest theme token | Parts |',
		'| --- | --- | --- | --- | --- |',
		...colourRoles.roles.map(row)
	];
}

/**
 * Pure: the plan as Daniel reviews it: the combined parts sheet first, then one row per part
 * grouped `page -> shared -> layout` with its crop, group badge, reuse/adapt/NEW action and users.
 */
export function planReviewTable(
	plan: ReviewablePlan,
	marks?: PlanMarks,
	colourRoles?: PlanColourRoles
): PlanReviewTable {
	const entries = planReviewEntries(plan, marks);
	const lines = entries.map(({ part, group, reuseLabel: actionText, image }) => {
		const picture = image ? `![${cell(part.name)}](${image})` : 'No crop';
		const users = part.usedBy.length ? part.usedBy.map(cell).join(', ') : '—';
		const action = actionText + sizeLabel(part.sizeVariants) + styleLabel(part.styleVariants);
		return `| ${cell(part.name)} | ${group} | ${picture} | ${action} | ${users} |`;
	});
	const sheetLine = entries.length
		? ['', `![Parts sheet for ${cell(plan.name)}](${partsSheetImage})`]
		: [];
	const markdown = [
		`# Plan for ${plan.name}`,
		...sheetLine,
		'',
		'| Part | Group | Image | Reuse | Used by |',
		'| --- | --- | --- | --- | --- |',
		...lines,
		...colourRolesSection(colourRoles)
	].join('\n');
	const crops = entries.flatMap(({ image }) => image ?? []);
	const images = [...(entries.length ? [partsSheetImage] : []), ...new Set(crops)];
	return { markdown: markdown + '\n', images };
}
