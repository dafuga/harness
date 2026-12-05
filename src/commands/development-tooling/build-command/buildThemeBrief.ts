// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import type { PartRows } from './buildPartRows.types';
import type { ColourToken } from './part-tester/partStyle.types';

const rule =
	'Dark theme: the shared tester judges this part a second time with data-theme="dark" on the html element, against the approved design drawn dark, at every size. Write colours as theme tokens only, so their dark values follow: never a literal colour, never a rule that holds in the light theme alone.';

const key = ({ use, token }: ColourToken) => `${use} ${token ?? ''}`;

/**
 * Pure: what a part is told of the dark theme, and the colours the dark design draws with
 * another token than the light one: those need a token that holds both, or a dark rule.
 */
export function themeBrief(part: PartRows): string[] {
	const { dark } = part;
	if (!dark) return [];
	const light = new Set((part.colours ?? []).map(key));
	const other = (dark.colours ?? []).filter((colour) => !light.has(key(colour)));
	const lines = other.map(
		(colour) => `- ${colour.use} ${hex(colour.colour)} in dark: ${colour.token ?? 'no token'}`
	);
	if (!lines.length) return [rule];
	const told = 'The dark design draws these with another token than the light one:';
	return [[rule, told, ...lines].join('\n')];
}
