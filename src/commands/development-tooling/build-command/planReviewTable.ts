// @harness-uid u_kw7hf3onif
import type { PlanMark, PlanMarks } from './componentRegistry.types';
import type { PlanReviewTable, ReviewablePlan, ReviewPart } from './planReviewTable.types';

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

/** Pure: a crop's file name, which also keys its picture in the review document. */
const crop = (part: ReviewPart) => (part.image ? part.image.split('/').at(-1)! : undefined);

/**
 * Pure: the plan as Daniel reviews it: one row a part with its crop as an image, shared and new
 * parts first. An unmarked shared or layout part comes before the page's own sections.
 */
export function planReviewTable(plan: ReviewablePlan, marks?: PlanMarks): PlanReviewTable {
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
		return `| ${cell(part.name)} | ${picture} | ${reuse(mark)} | ${users} |`;
	});
	const markdown = [
		`# Plan for ${plan.name}`,
		'',
		'| Part | Image | Reuse | Used by |',
		'| --- | --- | --- | --- |',
		...lines
	].join('\n');
	const images = rows.flatMap(({ part }) => crop(part) ?? []);
	return { markdown: markdown + '\n', images: [...new Set(images)] };
}
