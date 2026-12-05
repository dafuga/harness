// @harness-uid u_kw7hf3onif
import type { PartMark, PartRows } from '../buildPartRows.types';
import type { SeenMark } from './partLook.types';
import { sameColour } from './partStyleChecks';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const times = (count: number) => `${count} time${count === 1 ? '' : 's'}`;

/** The other characters the part draws as text, each with how often. */
function othersWords(seen: SeenMark[], value: string): string {
	const counts = new Map<string, number>();
	for (const { text } of seen.filter((mark) => mark.text !== value))
		counts.set(text, (counts.get(text) ?? 0) + 1);
	const said = [...counts].map(([text, count]) => `"${text}" ${times(count)}`);
	return said.length ? `; the part draws ${said.join(', ')}` : '';
}

/** One character of the design against the built part: drawn as often, in a colour it draws it in. */
function markFailure(design: PartMark[], seen: SeenMark[], viewport: string): RowFailure[] {
	const { value } = design[0];
	const ids = design.map((mark) => mark.id).join(', ');
	const drawn = seen.filter((mark) => mark.text === value);
	const fail = (check: 'look' | 'style', expected: string, said: string) => [
		{
			row: design[0].id,
			check,
			viewport,
			expected: `${expected}, as the design draws ${ids}`,
			seen: said
		}
	];
	if (drawn.length < design.length)
		return fail(
			'look',
			`the character "${value}" drawn as text ${times(design.length)}`,
			`"${value}" drawn ${times(drawn.length)}${othersWords(seen, value)}`
		);
	const colours = [...new Set(design.flatMap((mark) => mark.style.colour ?? []))];
	const right = (mark: SeenMark) =>
		!mark.style.colour || colours.some((colour) => sameColour(colour, mark.style.colour!));
	if (drawn.filter(right).length >= design.length) return [];
	const wrong = [...new Set(drawn.filter((mark) => !right(mark)).map((mark) => mark.style.colour))];
	return fail(
		'style',
		`the character "${value}" in text colour ${colours.join(' or ')}`,
		`text colour ${wrong.join(', ')}`
	);
}

/**
 * Pure: each character the design draws as text that is no word, such as a separator between
 * cells, against the built part: drawn at least as often (else a `look` failure that names the
 * characters the part draws instead), and in the colour the design draws it in (else `style`).
 * A reused component judged on its own rows, a contract without marks, or a sight that read
 * none judges nothing here.
 */
export function markFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	if (wanted.own || !sight.marks || !wanted.marks?.length) return [];
	const values = [...new Set(wanted.marks.map((mark) => mark.value))];
	return values.flatMap((value) =>
		markFailure(
			wanted.marks!.filter((mark) => mark.value === value),
			sight.marks!,
			viewport
		)
	);
}
