// @harness-uid u_kw7hf3onif
import type { ContractRow, PartPaint, PartRows } from '../buildPartRows.types';
import { hueFamily, hueGap, hueName } from './lookHue';
import { iconFailures, tokenSaid } from './partIconChecks';
import type { LookSaid, SeenLook } from './partLook.types';
import { rowLabel } from './partOrder';
import { linesSaid, shapeSaid, sizeSaid } from './partShapeChecks';
import { sameColour } from './partStyleChecks';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const most = 12;
const asDesigned = 'as the design has it';
const unstruck = 'no line through it';

/** A text the design strikes through is struck in the build, and one it does not is not. */
function struckSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.struck;
	if (wanted === undefined || seen.struck === undefined || wanted === seen.struck) return undefined;
	return wanted
		? [`${rowLabel(row)} struck through, ${asDesigned}`, unstruck]
		: [`${rowLabel(row)} with no line through it, ${asDesigned}`, 'struck through'];
}

/** A control the design draws dashed is dashed in the build, and one it does not is not. */
function borderSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.border;
	if (!wanted || !seen.border) return undefined;
	if ((wanted === 'dashed') === (seen.border === 'dashed')) return undefined;
	const drawn = seen.border === 'none' ? 'no border' : `a ${seen.border} border`;
	return wanted === 'dashed'
		? [`${rowLabel(row)} with a dashed border, ${asDesigned}`, drawn]
		: [`${rowLabel(row)} with no dashed border, ${asDesigned}`, drawn];
}

/** A control the design fills with a colour shows that colour; one it leaves unfilled shows none. */
function fillSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.fill;
	if (wanted === 'none')
		return typeof seen.fill === 'object'
			? [
					`${rowLabel(row)} not filled with a colour, ${asDesigned}`,
					`filled ${hueName(seen.fill.hue)}`
				]
			: undefined;
	if (!wanted || !seen.hues) return undefined;
	if (seen.hues.some((hue) => hueGap(hue, wanted.hue) <= hueFamily)) return undefined;
	const shown = seen.hues.map(hueName).join(', ');
	return [
		`${rowLabel(row)} filled ${hueName(wanted.hue)}, ${asDesigned}`,
		shown ? `filled ${shown}` : 'no strong colour on it'
	];
}

/**
 * A colour the crop paints is painted somewhere in the build: the colour itself, every channel
 * within 6 of 255. Two shades of one hue are two colours: #755200 is not #f6e7b4. Only rows
 * fixed before colours were read are judged on the family of hues.
 */
function paintSaid({ hue, colour }: PartPaint, { fills = [], colours }: PageSight): LookSaid {
	if (colour && colours) {
		if (colours.some((seen) => sameColour(seen, colour))) return undefined;
		const shown = colours.join(', ');
		return [
			`something painted ${colour}, as the design paints this element`,
			shown ? `painted here: ${shown}` : 'no colour painted'
		];
	}
	if (fills.some((fill) => hueGap(fill, hue) <= hueFamily)) return undefined;
	const shown = fills.map(hueName).join(', ');
	return [
		`something painted ${hueName(hue)}, as the design paints this element`,
		shown ? `painted here: ${shown}` : 'no strong colour painted'
	];
}

const rowKey = (row: ContractRow) =>
	`${row.kind}|${row.value.replace(/\s+/g, ' ').trim().toLowerCase()}`;

/** Per-key count and whether every design row with that text shares the exact same look. */
function rowGroups(rows: ContractRow[]) {
	const byKey = new Map<string, ContractRow[]>();
	for (const row of rows) {
		const key = rowKey(row);
		byKey.set(key, [...(byKey.get(key) ?? []), row]);
	}
	return new Map(
		[...byKey].map(([key, list]) => {
			const first = JSON.stringify(list[0].look ?? null);
			return [
				key,
				{ count: list.length, same: list.every((r) => JSON.stringify(r.look ?? null) === first) }
			];
		})
	);
}

/** A painted repeated row (such as a status badge sharing text with a heading) whose fill is absent. */
function repeatedPaintSaid(row: ContractRow, colours?: string[]): LookSaid {
	const bg = row.look?.style?.background;
	const token = row.look?.paint?.[0];
	if (!bg || !token || !colours || colours.some((seen) => sameColour(seen, bg))) return undefined;
	const shown = colours.join(', ');
	return [
		`${rowLabel(row)} painted ${bg} (${token}), as the design paints it`,
		shown ? `painted here: ${shown}` : 'no colour painted'
	];
}

const rowChecks = [struckSaid, borderSaid, fillSaid, tokenSaid, sizeSaid, linesSaid, shapeSaid];

const directMatch = (count: number, group?: { count: number; same: boolean }) =>
	count === 1 || (Boolean(group?.same) && count === group?.count);

/** Failures on one row: unique rows, unanimous repeated rows, or missing repeated-badge fills. */
function rowLookFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const failures: RowFailure[] = [];
	const tell = (row: string, said: LookSaid) => {
		if (said) failures.push({ row, check: 'look', viewport, expected: said[0], seen: said[1] });
	};
	const groups = rowGroups(wanted.rows);
	const seenKeys = new Set<string>();
	const seenFills = new Set<string>();
	wanted.rows.forEach((row, index) => {
		const { ok, count, look } = sight.rows[index];
		if (!ok) return;
		const key = rowKey(row);
		if (directMatch(count, groups.get(key))) {
			if (!look || (count > 1 && seenKeys.has(key))) return;
			seenKeys.add(key);
			rowChecks.forEach((check) => tell(row.id, check(row, look)));
			return;
		}
		const fillKey = `${key}|${row.look?.style?.background ?? ''}`;
		if (seenFills.has(fillKey)) return;
		seenFills.add(fillKey);
		tell(row.id, repeatedPaintSaid(row, sight.colours));
	});
	return failures;
}

/**
 * Pure: the look of the example render against the approved artboard. Only what the contract
 * stage read is judged: rows shown once, unanimous repeated rows (all matching design rows carry
 * the same look), and painted repeated rows whose design background does not appear in the part.
 */
export function lookFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const failures = rowLookFailures(wanted, sight, viewport);
	const tell = (row: string, said: LookSaid) => {
		if (said) failures.push({ row, check: 'look', viewport, expected: said[0], seen: said[1] });
	};
	(wanted.struck ?? []).forEach(({ id, value }, index) => {
		const struck = sight.struck?.[index];
		if (struck === false) tell(id, [`"${value}" struck through, ${asDesigned}`, unstruck]);
	});
	// A painted control is already judged as a row: one element, one line.
	const told = new Set(failures.map((failure) => failure.row));
	for (const paint of wanted.paints ?? [])
		if (sight.fills && !told.has(paint.id)) tell(paint.id, paintSaid(paint, sight));
	const icons = iconFailures(wanted.icons, sight.icons, { check: 'look', viewport });
	return [...failures, ...icons].slice(0, most);
}
