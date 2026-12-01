// @harness-uid u_h2cj5iwl23
import type { StepRow } from './stepPrompts';

// An apostrophe inside a word (the module's state) does not open or close a literal.
const quoted = /(?<!\w)'((?:[^'\\\n]|\\.)+)'(?!\w)|"((?:[^"\\\n]|\\.)+)"/g;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The quoted fixture values the row's Arrange and Call text name, in order, once each. */
export function rowLiterals(row: Pick<StepRow, 'arrange' | 'call'>): string[] {
	const found = new Set<string>();
	for (const match of (row.arrange + '\n' + row.call).matchAll(quoted))
		found.add(match[1] ?? match[2]);
	return [...found];
}

/** A short literal must appear as a quoted string; a longer one may appear anywhere (a regex too). */
function used(literal: string, text: string): boolean {
	if (literal.length > 2) return text.includes(literal);
	return new RegExp('([\'"`])' + escaped(literal) + '\\1').test(text);
}

/** Refuse a body that swaps the fixture values the row names for other ones. */
export function literalProblem(
	body: string,
	setup: string,
	row?: Pick<StepRow, 'arrange' | 'call'>
): string | undefined {
	if (!row) return;
	const missing = rowLiterals(row).filter((literal) => !used(literal, body + '\n' + setup));
	if (!missing.length) return;
	return (
		'The row names the fixture value' +
		(missing.length > 1 ? 's ' : ' ') +
		missing.map((literal) => JSON.stringify(literal)).join(', ') +
		' and the body does not use ' +
		(missing.length > 1 ? 'them' : 'it') +
		'. Build the fixture with exactly the values the Arrange and Call lines name; do not rename or replace them.'
	);
}

/** The same values, spelled out for the row prompt. */
export function literalLines(row: Pick<StepRow, 'arrange' | 'call'>): string[] {
	const literals = rowLiterals(row);
	if (!literals.length) return [];
	return [
		'- these exact fixture values from the row, used as they are written: ' +
			literals.map((literal) => JSON.stringify(literal)).join(', ')
	];
}
