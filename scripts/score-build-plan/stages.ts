import type { comparePlans } from './compare';
import type { Row } from './inputs';

type Pair = { reference?: Row; generated?: Row };
type Score = ReturnType<typeof comparePlans>;
function reused(row: Row) {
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
