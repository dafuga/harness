// @harness-uid u_kw7hf3onif
import { innerBrief } from './buildInnerBrief';
import { lookBrief } from './buildLookBrief';
import { narrowBrief, phoneBrief } from './buildPhoneBrief';
import { themeBrief } from './buildThemeBrief';
import type { BuildRows, ContractRow, PartRows } from './buildPartRows.types';
import { shellFacts } from './buildShellBrief';
import { styleBrief } from './buildStyleBrief';
import { isLayoutPart } from './buildLayoutPlan';
import type { BuildPartKind, PublishedPlan } from './buildTask.types';

/**
 * A brief longer than this names the part's fact file instead of holding the facts. The task
 * queue takes 16,000 characters; the room left is for what a brief gains after the facts are out.
 */
export const briefFactsLimit = 12_000;

const rowLine = (row: ContractRow) =>
	`- ${row.id} ${row.kind === 'text' ? 'text' : row.role} "${row.value}"` +
	(row.placeholder ? `, placeholder "${row.placeholder}"` : '');

/** Pure: the rows a part is judged on, as its worker reads them. */
export const rowsList = (rows: PartRows) =>
	`Contract rows, fixed by the build before you started (design element, kind, example value):\n${rows.rows.map(rowLine).join('\n') || '- none'}`;

/** Pure: everything the contract stage fixed for one part by script: its rows, look, style, place, narrow sizes and dark theme. */
export const partFacts = (kind: BuildPartKind, rows: PartRows) => [
	rowsList(rows),
	...shellFacts(rows),
	...lookBrief(rows),
	...styleBrief(rows),
	...innerBrief(rows),
	...phoneBrief(kind, rows),
	...narrowBrief(kind, rows, 'tablet'),
	...themeBrief(rows)
];

/** Pure: where a part's facts are committed, beside the plan's rows. */
export const partFactsPath = (folder: string, part: string) =>
	`${folder}/part-facts/${part
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')}.md`;

/**
 * Pure: the fact file of every part of a plan. A brief that fits holds the same words itself; one
 * that would pass the task limit names its file, so a page of any size is told all of its facts.
 */
export function partFactFiles(plan: PublishedPlan, fixed: Pick<BuildRows, 'parts'>) {
	// A component is told nothing of the phone, a section its share, the page the whole artboard.
	const shared = new Set(plan.shared.map((part) => part.name));
	const layouts = new Set([...plan.main, ...plan.shared].filter(isLayoutPart).map((p) => p.name));
	const kind = ({ part }: PartRows): BuildPartKind => {
		if (layouts.has(part)) return 'layout';
		if (shared.has(part)) return 'component';
		return part === plan.name ? 'page' : 'section';
	};
	return fixed.parts.map((rows) => ({
		path: partFactsPath(plan.folder, rows.part),
		text: partFacts(kind(rows), rows).join('\n\n') + '\n'
	}));
}
