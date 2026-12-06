// @harness-uid u_kw7hf3onif
import type { PartRows } from '../buildPartRows.types';
import { besideFailures } from './partBeside';
import { iconFailures } from './partIconChecks';
import { copyFailures } from './partLayoutUse';
import { orderFailures, rowLabel } from './partOrder';
import { groundFailures } from './partPhoneGround';
import { phoneTypeFailures } from './partPhoneType';
import type { PartReport, PhoneLooks, RowFailure, Viewport } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const most = 12;
const phone: Viewport = { width: 390, height: 844 };
const check = 'phone' as const;
const size = (view: Viewport) => `${view.width}x${view.height}`;
const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const alike = (one: { value: string }, other: { value: string }) =>
	fold(one.value) === fold(other.value);

/** Pure: a document wider than the phone makes a person scroll sideways. */
export function sidewaysFailures(target: string, sight: PageSight, view: Viewport): RowFailure[] {
	if (sight.wide === undefined || sight.wide <= view.width + 1) return [];
	const over = sight.over ? `: ${sight.over}` : '';
	return [
		{
			...{ row: target, check, viewport: size(view) },
			expected: `no sideways scroll at ${view.width}px wide`,
			seen: `the page is ${sight.wide}px wide${over}`
		}
	];
}

/**
 * Pure: the page at the phone size against the approved phone artboard. Every row of that
 * artboard is shown, a desktop row it leaves out is not, and its rows keep its order from top to
 * bottom and side by side; a text is set as that artboard sets it (`phoneTypeFailures`).
 * `stacked` is the sight of the desktop rows at the phone size.
 */
export function phoneFailures(
	wanted: PartRows,
	stacked: PageSight,
	shown: PageSight,
	view: Viewport
): RowFailure[] {
	if (!wanted.phone) return [];
	const { rows, absent } = wanted.phone;
	const viewport = size(view);
	const missing = rows.flatMap((row, index) =>
		shown.rows[index].ok
			? []
			: [
					{
						...{ row: row.id, check, viewport },
						expected: `${rowLabel(row)} shown at the phone size, as the phone design has it`,
						seen: shown.rows[index].seen
					}
				]
	);
	const once = (shown: number) => (shown === 1 ? 'shown once' : `shown ${shown} times`);
	const fewer = rows.flatMap((row, index) => {
		const { ok, count } = shown.rows[index];
		// A title and the label of a button are two rows of one text: both showings are counted.
		const same = rows.filter((other) => other.kind === row.kind && alike(other, row));
		const times = same.reduce((sum, other) => sum + (other.times ?? 1), 0);
		if (!ok || same[0] !== row || row.kind !== 'text' || times < 2 || count >= times) return [];
		const expected = `${rowLabel(row)} shown ${times} times at the phone size, as the phone design has it`;
		return [{ ...{ row: row.id, check, viewport }, expected, seen: once(count) }];
	});
	const told = new Set<string>();
	const extra = wanted.rows.flatMap((row, index) => {
		if (!absent.includes(row.id) || !stacked.rows[index].ok || told.has(row.id)) return [];
		told.add(row.id);
		const expected = `${rowLabel(row)} not shown at the phone size: the phone design leaves it out`;
		return [{ ...{ row: row.id, check, viewport }, expected, seen: 'shown, as on the desktop' }];
	});
	return [
		...missing.slice(0, most),
		...fewer.slice(0, most),
		...phoneTypeFailures(rows, shown.rows, viewport),
		...iconFailures(wanted.phone.icons, shown.icons, { check, viewport }),
		...extra.slice(0, most),
		...orderFailures(rows, shown.rows, viewport),
		...besideFailures({ part: wanted.part, rows }, shown, viewport)
	];
}

/**
 * A section or the page at the phone size: it never scrolls sideways, and a page whose phone
 * artboard the contract stage read is judged against it. Without phone facts the desktop rows
 * are only looked at there: the phone artboard is its own layout and may leave them out.
 */
export async function judgePhone(
	{ target, rows: wanted }: { target: string; rows: PartRows },
	report: PartReport,
	{ example, at, desk, wide }: PhoneLooks
) {
	const facts = wanted.phone;
	const view = facts ? { width: facts.width, height: facts.height } : phone;
	const small = await at()(example, view, 'example', []);
	report.failures.push(...sidewaysFailures(target, small, view));
	report.failures.push(...copyFailures(small.copies, size(view)));
	if (facts) {
		const part = { part: wanted.part, rows: facts.rows };
		const shown = await at(part)(example, view, 'phone', []);
		report.failures.push(...phoneFailures(wanted, small, shown, view));
		report.failures.push(...groundFailures(facts.ground, shown.screen, target, size(view)));
		report.notes.push(
			`At ${size(view)} the ${facts.rows.length} rows of the approved phone artboard were judged; ${facts.absent.length} desktop elements it leaves out must not be shown there.`
		);
		return;
	}
	const gone = wanted.rows.filter((_, index) => desk.rows[index].ok && !small.rows[index].ok);
	const ids = gone.map((row) => row.id).join(', ');
	report.notes.push(
		`At ${size(view)} rows and order were not judged: the plan lists no elements for the phone artboard. Of the rows seen at ${size(wide)}, ${gone.length} are not seen there${ids && ': ' + ids}.`
	);
}
