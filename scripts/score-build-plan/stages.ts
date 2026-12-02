import type { comparePlans } from './compare';
import type { Row } from './inputs';

type Pair = { reference?: Row; generated?: Row };
type Score = ReturnType<typeof comparePlans>;
function reused(row: Pick<Row, 'status'>) {
	return row.status === 'reuse' || row.status === 'planned reuse';
}

function counts(name: string, pairs: Pair[], belongs: (row: Row) => boolean) {
	let found = 0,
		missed = 0,
		extra = 0,
		agree = 0;
	for (const pair of pairs) {
		const reference = pair.reference && belongs(pair.reference) ? pair.reference : undefined;
		const generated = pair.generated && belongs(pair.generated) ? pair.generated : undefined;
		if (reference && generated) {
			found++;
			if (reused(reference) === reused(generated)) agree++;
		} else if (reference) missed++;
		else if (generated) extra++;
	}
	return [name, String(found), String(missed), String(extra), found ? agree + '/' + found : '—'];
}

/** Partition each side independently so a misplaced unit is visible in both affected steps. */
export function stageRows(score: Score) {
	return [
		counts('1. Data', score.data, () => true),
		counts('2. Main', score.parts, (r) => r.ownership === 'page-specific'),
		counts('3. Shared', score.parts, (r) => r.ownership === 'shared')
	];
}

export type Scope = 'data' | 'main' | 'shared';
export interface Selection {
	id: string;
	status: string;
}

/** Score model-selected IDs even if the renderer adds, drops or reclassifies a unit later. */
export function scoreSelections(score: Score, scope: Scope, selections: Selection[]) {
	const pairs = scope === 'data' ? score.data : score.parts;
	const expected = pairs.flatMap(({ reference }) => {
		if (!reference) return [];
		if (scope === 'main' && reference.ownership !== 'page-specific') return [];
		if (scope === 'shared' && reference.ownership !== 'shared') return [];
		return [reference];
	});
	const ids = new Map(pairs.flatMap((p) => (p.generated ? [[p.generated.id, p.id] as const] : [])));
	const chosen = new Map(selections.map((unit) => [ids.get(unit.id) ?? unit.id, unit]));
	if (chosen.size !== selections.length)
		throw new Error('Duplicate selection in ' + scope + ' step');
	const wanted = new Set(expected.map((r) => r.id));
	const matched = expected.flatMap((row) => {
		const unit = chosen.get(row.id);
		return unit ? [{ reference: row, generated: unit }] : [];
	});
	return {
		found: matched.length,
		missed: expected.filter((e) => !chosen.has(e.id)).map((e) => e.id),
		extra: [...chosen].filter(([id]) => !wanted.has(id)).map(([, unit]) => unit.id),
		agree: matched.filter(({ reference, generated }) => reused(reference) === reused(generated))
			.length
	};
}
