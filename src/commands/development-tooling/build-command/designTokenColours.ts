// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { declarations, isRootRule, tokenCss, withTokens } from './designArtboardTokens';
import type { Declared, TokenBlock } from './designArtboardTokens.types';
import type { DrawnArtboard } from './designReferenceDrawing.types';

/** A failure quotes this many literal colours at most. */
const quoted = 8;
const literal = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/gi;
/** Properties that can hold a colour name: custom ones, and the ones that paint. */
const paints =
	/^--|color|background|border|outline|shadow|fill|stroke|decoration|caret|accent|column-rule/i;
const colourNames = new Set(
	(
		'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
		'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
		'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
		'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
		'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
		'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
		'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
		'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
		'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
		'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ' +
		'magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
		'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ' +
		'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
		'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
		'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
		'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
		'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
	).split(' ')
);

/**
 * The colours a declaration writes out itself: hex and functional notations anywhere, colour
 * names where a colour can stand. Token reads, mixes of tokens, transparent and currentColor are
 * not literal.
 * @pure
 */
export function literalColours(made: Declared): string[] {
	const { name, value } = made;
	const plain = value.replace(/(["'])(?:(?!\1).)*\1/g, ' ').replace(/url\([^)]*\)/gi, ' ');
	const found: string[] = plain.match(literal) ?? [];
	if (!paints.test(name)) return found;
	const rest = plain.replace(literal, ' ').replace(/--[\w-]+/g, ' ');
	for (const word of rest.match(/(?<![\w-])[a-z]+(?![\w(-])/gi) ?? [])
		if (colourNames.has(word.toLowerCase())) found.push(word);
	return found;
}

/** The shared tokens an artboard defines again, and the colours it writes out, each with its place. */
function tokenSlips(html: string, tokens?: TokenBlock) {
	const owned = new Set(tokens ? [...Object.keys(tokens.light), ...Object.keys(tokens.dark)] : []);
	const again = new Set<string>();
	const written = new Set<string>();
	for (const made of declarations(html)) {
		const custom = made.name.startsWith('--');
		if (custom && owned.has(made.name)) again.add(made.name);
		else if (tokens || !custom || !isRootRule(made.where))
			for (const colour of literalColours(made))
				written.add(colour + ' (' + made.where + ' ' + made.name + ')');
	}
	return { again: [...again].sort(), written: [...written] };
}

const plural = (count: number) => (count > 1 ? 's' : '');

/**
 * Why a drawn artboard does not take its colours from the shared tokens: it defines one of them
 * again, or writes a colour out. Without a shared block the artboard's own :root rules are where
 * its colours are written.
 * @pure
 */
export function tokenFailure(html: string, tokens?: TokenBlock): string | undefined {
	const { again, written } = tokenSlips(html, tokens);
	if (again.length)
		return (
			'it redefines the design token' +
			plural(again.length) +
			' ' +
			again.join(', ') +
			': the tool writes the tokens, so remove every definition of them and use their given values.'
		);
	if (!written.length) return undefined;
	return (
		'it writes ' +
		written.length +
		' literal colour' +
		plural(written.length) +
		' outside ' +
		(tokens ? 'the design tokens' : 'its :root token rules') +
		(': ' + written.slice(0, quoted).join('; ')) +
		'. Take every colour from a token with var(--name); mix a tint as color-mix(in srgb, var(--name) 12%, transparent).'
	);
}

/** A drawn artboard that passed the token rules, with the shared block written into it. */
export function tokenChecked(
	layout: string,
	made: DrawnArtboard,
	tokens?: TokenBlock
): DrawnArtboard {
	const failure = tokenFailure(made.html, tokens);
	if (failure) throw new ExpectedCliError(layout + ' artboard: ' + failure);
	return tokens ? { ...made, html: withTokens(made.html, tokens) } : made;
}

/** What a drawing model is told about the tokens the tool writes into its artboard. @pure */
export const tokenRule = (tokens: TokenBlock): string =>
	'The tool writes these design tokens into the artboard for you, ahead of your <style>; the second rule holds the dark values:\n' +
	tokenCss(tokens) +
	'\nTake every colour from them with var(--name); where a measured colour is named above, use the token that holds it. Mix a tint as color-mix(in srgb, var(--name) 12%, transparent). Never define or override one of these properties, and write no literal colour anywhere, in CSS or in SVG attributes: no hex, rgb(), hsl() or colour name (currentColor and transparent are fine). Use their font, radius and spacing tokens the same way.';
