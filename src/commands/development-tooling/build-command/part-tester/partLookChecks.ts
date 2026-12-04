// @harness-uid u_kw7hf3onif
import type { ContractRow, PartPaint, PartRows } from '../buildPartRows.types';
import { hueFamily, hueGap, hueName } from './lookHue';
import { iconFailures, tokenSaid } from './partIconChecks';
import type { LookSaid, SeenLook } from './partLook.types';
import { markFailures } from './partMarks';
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

/** The design's own token is on the row: its fill is whatever the theme makes of that token. */
const tokenOn = (row: ContractRow, seen: SeenLook) =>
	Boolean(row.look?.paint?.length) && Boolean(seen.paint?.painted.length);

/**
 * A control the design fills with a colour shows that colour; one it leaves unfilled shows none.
 * A theme may make a wash of the token a design fills with: painted with it, the control passes.
 */
function fillSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.fill;
	if (wanted === 'none')
		return typeof seen.fill === 'object'
			? [
					`${rowLabel(row)} not filled with a colour, ${asDesigned}`,
					`filled ${hueName(seen.fill.hue)}`
				]
			: undefined;
	if (!wanted || !seen.hues || tokenOn(row, seen)) return undefined;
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

/**
 * Pure: the look of the example render against the approved artboard. Only what the contract
 * stage read is judged, and only on a row the page shows exactly once: a row without a look, a
 * loose text the part does not show, a part without paints are all left alone.
 */
export function lookFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const failures: RowFailure[] = [];
	const tell = (row: string, said: LookSaid) => {
		if (said) failures.push({ row, check: 'look', viewport, expected: said[0], seen: said[1] });
	};
	wanted.rows.forEach((row, index) => {
		const { ok, count, look } = sight.rows[index];
		if (!ok || count !== 1 || !look) return;
		const checks = [struckSaid, borderSaid, fillSaid, tokenSaid, sizeSaid, linesSaid, shapeSaid];
		for (const said of checks) tell(row.id, said(row, look));
	});
	(wanted.struck ?? []).forEach(({ id, value }, index) => {
		const struck = sight.struck?.[index];
		if (struck === false) tell(id, [`"${value}" struck through, ${asDesigned}`, unstruck]);
	});
	// A painted control is already judged as a row: one element, one line.
	const told = new Set(failures.map((failure) => failure.row));
	for (const paint of wanted.paints ?? [])
		if (sight.fills && !told.has(paint.id)) tell(paint.id, paintSaid(paint, sight));
	const icons = iconFailures(wanted.icons, sight.icons, { check: 'look', viewport });
	return [...failures, ...icons, ...markFailures(wanted, sight, viewport)].slice(0, most);
}
