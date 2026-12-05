// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows } from '../buildPartRows.types';
import type { NarrowSize } from '../designSizes';
import { besideFailures } from './partBeside';
import { iconFailures } from './partIconChecks';
import { copyFailures } from './partLayoutUse';
import { orderFailures, rowLabel } from './partOrder';
import { groundFailures } from './partPhoneGround';
import { phoneTypeFailures } from './partPhoneType';
import type { NarrowInput, NarrowViewport, PhoneLooks } from './partThemes.types';
import type { PartReport, RowFailure, Viewport } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const most = 12;
const phone: Viewport = { width: 390, height: 844 };
const size = (view: Viewport) => `${view.width}x${view.height}`;
const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const alike = (one: { value: string }, other: { value: string }) =>
	fold(one.value) === fold(other.value);

/** Pure: a document wider than the phone makes a person scroll sideways. */
export function sidewaysFailures(
	target: string,
	sight: PageSight,
	view: Viewport,
	check: NarrowSize = 'phone'
): RowFailure[] {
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
 * Pure: the page at a narrow size against the approved artboard of that size. Every row of that
 * artboard is shown, a desktop row it leaves out is not, and its rows keep its order from top to
 * bottom and side by side; a text is set as that artboard sets it (`phoneTypeFailures`).
 * `stacked` is the sight of the desktop rows at that size.
 */
export function phoneFailures(
	wanted: PartRows,
	stacked: PageSight,
	shown: PageSight,
	view: NarrowViewport
): RowFailure[] {
	const check = view.check ?? 'phone';
	const facts = wanted[check];
	if (!facts) return [];
	const { rows, absent } = facts;
	const viewport = size(view);
	const missing = rows.flatMap((row, index) =>
		shown.rows[index].ok
			? []
			: [
					{
						...{ row: row.id, check, viewport },
						expected: `${rowLabel(row)} shown at the ${check} size, as the ${check} design has it`,
						seen: shown.rows[index].seen
					}
				]
	);
	const told = new Set<string>();
	const extra = wanted.rows.flatMap((row, index) => {
		if (!absent.includes(row.id) || !stacked.rows[index].ok || told.has(row.id)) return [];
		told.add(row.id);
		const expected = `${rowLabel(row)} not shown at the ${check} size: the ${check} design leaves it out`;
		return [{ ...{ row: row.id, check, viewport }, expected, seen: 'shown, as on the desktop' }];
	});
	return [
		...missing.slice(0, most),
		...fewerFailures(rows, shown, { check, viewport }).slice(0, most),
		...phoneTypeFailures(rows, shown.rows, viewport, check),
		...iconFailures(facts.icons, shown.icons, { check, viewport }),
		...extra.slice(0, most),
		...orderFailures(rows, shown.rows, viewport),
		...besideFailures({ part: wanted.part, rows }, shown, viewport)
	];
}

/** A text the narrow artboard shows several times is shown as often by the built part. */
function fewerFailures(
	rows: ContractRow[],
	shown: PageSight,
	{ check, viewport }: { check: NarrowSize; viewport: string }
): RowFailure[] {
	const once = (times: number) => (times === 1 ? 'shown once' : `shown ${times} times`);
	return rows.flatMap((row, index) => {
		const { ok, count } = shown.rows[index];
		// A title and the label of a button are two rows of one text: both showings are counted.
		const same = rows.filter((other) => other.kind === row.kind && alike(other, row));
		const times = same.reduce((sum, other) => sum + (other.times ?? 1), 0);
		if (!ok || same[0] !== row || row.kind !== 'text' || times < 2 || count >= times) return [];
		const expected = `${rowLabel(row)} shown ${times} times at the ${check} size, as the ${check} design has it`;
		return [{ ...{ row: row.id, check, viewport }, expected, seen: once(count) }];
	});
}

/**
 * A section or the page at the narrow sizes: at the phone size always, at the tablet size when
 * the contract stage read the approved tablet artboard. Each failure is marked with its size.
 */
export async function judgePhone(input: NarrowInput, report: PartReport, looks: PhoneLooks) {
	await judgeNarrow('phone', input, report, looks);
	if (input.rows.tablet) await judgeNarrow('tablet', input, report, looks);
}

/**
 * A narrow size: the part never scrolls sideways there, and a page whose artboard of that size
 * the contract stage read is judged against it. Without those facts the desktop rows are only
 * looked at: the narrow artboard is its own layout and may leave them out.
 */
async function judgeNarrow(
	which: NarrowSize,
	{ target, rows: wanted }: NarrowInput,
	report: PartReport,
	{ example, at, desk, wide }: PhoneLooks
) {
	const facts = wanted[which];
	const view = facts ? { width: facts.width, height: facts.height } : phone;
	const small = await at()(example, view, 'example', []);
	const found = [
		...sidewaysFailures(target, small, view, which),
		...copyFailures(small.copies, size(view))
	];
	if (facts) {
		const part = { part: wanted.part, rows: facts.rows };
		const shown = await at(part)(example, view, which, []);
		found.push(...phoneFailures(wanted, small, shown, { ...view, check: which }));
		found.push(...groundFailures(facts.ground, shown.screen, { row: target, view, which }));
		report.notes.push(
			`At ${size(view)} the ${facts.rows.length} rows of the approved ${which} artboard were judged; ${facts.absent.length} desktop elements it leaves out must not be shown there.`
		);
	} else {
		const gone = wanted.rows.filter((_, index) => desk.rows[index].ok && !small.rows[index].ok);
		const ids = gone.map((row) => row.id).join(', ');
		report.notes.push(
			`At ${size(view)} rows and order were not judged: the plan lists no elements for the ${which} artboard. Of the rows seen at ${size(wide)}, ${gone.length} are not seen there${ids && ': ' + ids}.`
		);
	}
	report.failures.push(...found.map((failure) => ({ ...failure, size: which })));
}
