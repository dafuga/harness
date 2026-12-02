import { closestCrops, comparePlans } from './compare';
import { callReport } from './callReport';
import { stageRows } from './stages';
import type { Page, Row } from './inputs';
type Pair = { reference?: Row; generated?: Row };
type Score = ReturnType<typeof comparePlans>;
function table(headers: string[], rows: string[][]) {
	const cell = (v: string) =>
		v.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
	const line = (row: string[]) => '| ' + row.map(cell).join(' | ') + ' |';
	return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}

function outcome({ reference, generated }: Pair) {
	if (!reference) return 'extra';
	if (!generated) return 'missed';
	return reference.id === generated.id ? 'found' : 'found by name';
}

function rowName(r?: Row) {
	return r ? r.name + ' (' + r.id + ')' : '—';
}

function field(a?: string, b?: string) {
	return a && a === b ? a : (a ?? '—') + ' → ' + (b ?? '—');
}

function summary(score: Score) {
	const inventory = (name: string, pairs: Pair[]) => [
		name,
		String(pairs.filter((p) => p.reference && p.generated).length),
		String(pairs.filter((p) => !p.generated).length),
		String(pairs.filter((p) => !p.reference).length)
	];
	const relations = (name: string, edges: Score['uses']) => [
		name,
		String(edges.found),
		String(edges.missed.length),
		String(edges.extra.length)
	];
	const found = score.parts.filter((p) => p.generated && p.reference);
	const agreement = (key: 'ownership' | 'status') =>
		found.filter((p) => p.reference?.[key] === p.generated?.[key]).length;
	const ious = score.parts.flatMap((p) => (p.iou === undefined ? [] : [p.iou]));
	const n = score.parts.filter((p) => p.reference).length;
	return [
		table(
			['Inventory', 'Found', 'Missed', 'Extra'],
			[
				inventory('Visual parts', score.parts),
				relations('Visual uses', score.uses),
				inventory('Non-visual modules', score.data),
				relations('Non-visual uses', score.dataUses)
			]
		),
		'',
		table(
			['Matched visual parts', 'Result'],
			[
				['Shared or page-specific agrees', agreement('ownership') + '/' + found.length],
				['Build status agrees', agreement('status') + '/' + found.length],
				['Comparable crops / reference parts', ious.length + '/' + n],
				[
					'Mean intersection over union of comparable crops',
					ious.length ? (ious.reduce((a, b) => a + b, 0) / ious.length).toFixed(3) : 'unavailable'
				]
			]
		)
	].join('\n');
}

function cropResult(p: Score['parts'][number], sameBoard: boolean) {
	if (p.iou !== undefined) return p.iou.toFixed(3);
	if (!p.reference || !p.generated) return 'unmatched part';
	if (!sameBoard) return 'different artboards';
	if (!p.reference.rect && !p.generated.rect) return 'both crops missing';
	return p.reference.rect ? 'generated crop missing' : 'reference crop missing';
}

function edgeRows(score: Score) {
	const rows: string[][] = [];
	for (const [kind, edges] of [
		['Visual', score.uses],
		['Non-visual', score.dataUses]
	] as const) {
		for (const key of ['missed', 'extra'] as const)
			for (const edge of edges[key]) rows.push([kind, key, edge.caller, edge.used]);
	}
	return rows;
}

function cropLeads(score: Score, generated: Page) {
	const rows = score.parts.flatMap(({ reference, generated: found }) => {
		if (!score.sameBoard || !reference || found) return [];
		return closestCrops(reference, generated.parts).map(({ row, iou }) => [
			reference.name,
			rowName(row),
			field(reference.ownership, row.ownership),
			field(reference.status, row.status),
			iou.toFixed(3)
		]);
	});
	if (!rows.length) return [];
	return [
		'## Nearby crops for missed identities',
		'',
		'For each missed identity with overlapping pixels, the table shows the closest generated rectangle, including ties. Multiple parts can occupy the same rectangle. These suggestions receive no identity or uses credit.',
		'',
		table(
			[
				'Reference part',
				'Closest generated part',
				'Ownership (ref → gen)',
				'Status (ref → gen)',
				'Crop IoU'
			],
			rows
		),
		''
	];
}

function modelCalls(score: Score, page: Page) {
	if (!page.steps?.length) return [];
	const { rows, differences } = callReport(score, page.steps);
	return [
		'## Model selections by call',
		'',
		table(['Step', 'Model', 'Minutes', 'USD', 'Found', 'Missed', 'Extra', 'Reuse agreement'], rows),
		'',
		'Counts use the unit IDs and reuse decisions selected in each call before the renderer expands the plan.',
		'',
		...(differences.length ? [table(['Step', 'Result', 'Unit'], differences), ''] : [])
	];
}

function inputsTable(reference: Page, generated: Page) {
	const row = (label: string, page: Page) => [
		label,
		page.buildRevision,
		page.sourceRevision,
		page.artboard,
		page.artboardBlob
	];
	return table(
		['Input', 'Build revision', 'Source revision', 'Artboard', 'Artboard blob'],
		[row('Handwritten reference', reference), row('Generated plan', generated)]
	);
}

function visualTable(score: Score) {
	const details = score.parts.map((p) => [
		outcome(p),
		rowName(p.reference),
		rowName(p.generated),
		field(p.reference?.ownership, p.generated?.ownership),
		field(p.reference?.status, p.generated?.status),
		cropResult(p, score.sameBoard)
	]);
	return table(
		[
			'Result',
			'Reference part',
			'Generated part',
			'Ownership (ref → gen)',
			'Status (ref → gen)',
			'Crop IoU'
		],
		details
	);
}

export function report(reference: Page, generated: Page) {
	const score = comparePlans(reference, generated);
	const data = score.data.map((p) => [
		outcome(p),
		rowName(p.reference),
		rowName(p.generated),
		field(p.reference?.status, p.generated?.status)
	]);
	const differences = edgeRows(score);
	return [
		'# ' + reference.name + ' plan comparison',
		'',
		inputsTable(reference, generated),
		'',
		...modelCalls(score, generated),
		summary(score),
		'',
		'## Data, main and shared components',
		'',
		table(
			['Step scope in the rendered plan', 'Found', 'Missed', 'Extra', 'Reuse agreement'],
			stageRows(score)
		),
		'',
		'Reuse agreement compares unchanged or planned reuse against work (build or adapt) among identities found in the same scope. A misplaced identity is missed in its reference scope and extra in its generated scope. These counts describe the assembled plan, including data added by registry traversal.',
		'',
		'Visual parts match by unit ID first. Distinct proposed IDs can match by a unique, equal name (ignoring case and whitespace). Non-visual modules match by unit ID. Each uses edge runs from caller to dependency.',
		'',
		'## Visual parts',
		'',
		visualTable(score),
		'',
		'Crop IoU measures the intersection area divided by the union area in artboard CSS pixels. Identical rectangles score 1 and disjoint rectangles score 0. The mean includes comparable pairs only.',
		'',
		...cropLeads(score, generated),
		'## Non-visual modules',
		'',
		table(['Result', 'Reference module', 'Generated module', 'Status (ref → gen)'], data),
		'',
		'## Uses differences',
		'',
		differences.length
			? table(['Kind', 'Result', 'Caller', 'Dependency'], differences)
			: 'All recorded uses agree.',
		''
	].join('\n');
}
