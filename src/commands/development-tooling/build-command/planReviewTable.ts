// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import type { PlanMark, PlanMarks } from './componentRegistry.types';
import type {
	PlanColourRole,
	PlanColourRoles,
	PlanReviewTable,
	ReviewablePlan,
	ReviewPart
} from './planReviewTable.types';

/** Shared parts first, the ones this page makes before the ones it reuses; then the page's own. */
const order: Record<PlanMark['mark'] | 'unmarked', number> = {
	'new-shared': 0,
	'reuse-planned': 1,
	'reuse-existing': 1,
	unmarked: 2,
	'page-specific': 3
};

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** Pure: what the plan says the build does with a part, in a few words. */
function reuse(mark: PlanMark | undefined) {
	if (!mark) return '—';
	if (mark.mark === 'new-shared') return `New shared ${mark.component ?? ''}`.trim();
	if (mark.mark === 'page-specific') return 'This page only';
	const by =
		mark.mark === 'reuse-planned' ? `planned by ${mark.owner ?? 'another page'}` : 'existing';
	return `Reuse ${mark.component ?? ''} (${by})`.replace(/\s+/g, ' ');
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
 * Pure: the plan as Daniel reviews it: one row a part with its crop as an image, shared and new
 * parts first. An unmarked shared or layout part comes before the page's own sections.
 */
export function planReviewTable(
	plan: ReviewablePlan,
	marks?: PlanMarks,
	colourRoles?: PlanColourRoles
): PlanReviewTable {
	const by = new Map((marks?.marks ?? []).map((row) => [row.part, row]));
	const shared = [...(plan.layout ?? []), ...plan.shared];
	const rows = [
		...shared.map((part) => ({ part, own: false })),
		...plan.main.map((part) => ({ part, own: true }))
	]
		.map(({ part, own }) => {
			const mark = by.get(part.name);
			const unmarked = own ? order['page-specific'] : order.unmarked;
			return { part, mark, rank: mark ? order[mark.mark] : unmarked };
		})
		.sort((a, b) => a.rank - b.rank);
	const lines = rows.map(({ part, mark }) => {
		const image = crop(part);
		const picture = image ? `![${cell(part.name)}](${image})` : 'No crop';
		const users = part.usedBy.length ? part.usedBy.map(cell).join(', ') : '—';
		return `| ${cell(part.name)} | ${picture} | ${reuse(mark) + sizeLabel(part.sizeVariants) + styleLabel(part.styleVariants)} | ${users} |`;
	});
	const markdown = [
		`# Plan for ${plan.name}`,
		'',
		'| Part | Image | Reuse | Used by |',
		'| --- | --- | --- | --- |',
		...lines,
		...colourRolesSection(colourRoles)
	].join('\n');
	const images = rows.flatMap(({ part }) => crop(part) ?? []);
	return { markdown: markdown + '\n', images: [...new Set(images)] };
}
