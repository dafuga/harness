import { appStyleTokensConfig as config } from '../../../../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';

// Mirrors Reports admission. The factory cannot depend on test modules.
export function designIssue(prop: string, value: string): string | undefined {
	if (!prop.startsWith('--') && !config.designProperties.test(prop)) return undefined;
	const remaining = withoutVariables(value);
	if (prop.startsWith('--hx-') && remaining.trim()) return 'public token override';
	if (literalDesign(prop.includes('font-family') ? 'font-family' : prop, remaining))
		return 'design literal';
	return undefined;
}

/** Remove references while retaining their fallbacks so a literal fallback cannot hide debt. */
function withoutVariables(value: string): string {
	let previous = '';
	while (previous !== value) {
		previous = value;
		value = value.replace(/var\(\s*--[\w-]+\s*(?:,\s*([^()]*))?\)/g, '$1');
	}
	return value;
}

function literalDesign(property: string, value: string): boolean {
	value = value.replace(/url\([^)]*\)/g, '');
	if (/#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(/i.test(value)) return true;
	if (namedCssColors.test(value)) return true;
	if (/filter$/.test(property) && /\(\s*[^)\s]/.test(value)) return true;
	if (
		/^(?:transition|animation)/.test(property) &&
		/\b(?:linear|ease(?:-in|-out|-in-out)?|step-start|step-end)\b/.test(value)
	)
		return true;
	if (
		/(?:^|[^\w-])-?(?:\d*\.)?\d+(?:px|rem|em|ch|ms|s)\b/.test(
			value.replace(/(?<![\d.])0(?:px|rem|em|ch|ms|s)\b/g, '0')
		)
	)
		return true;
	return typographyOrScalar(property, value);
}

function typographyOrScalar(property: string, value: string): boolean {
	if (
		/^(?:font-weight|line-height|opacity|z-index)$/.test(property) &&
		/(?:^|\s)(?!0(?:\s|$))(?:\d|\.\d)/.test(value)
	)
		return true;
	if (property === 'border-radius' && /[1-9][\d.]*%/.test(value)) return true;
	if (config.typographyProperties.test(property))
		return Boolean(
			value.trim().replace(/\b(?:inherit|initial|unset|revert(?:-layer)?)\b|[\s,0]/g, '')
		);
	return false;
}

/** Literal style directives and SVG paints follow the same rules as stylesheets. */
export function inlineStyle(item: Record<string, unknown>): string | undefined {
	if (!['Attribute', 'StyleDirective'].includes(String(item.type)) || !Array.isArray(item.value))
		return undefined;
	const parts = item.value as Array<{ type: string; data?: string }>;
	if (!parts.every((part) => part.type === 'Text')) return undefined;
	const value = parts.map((part) => part.data).join('');
	if (item.type === 'StyleDirective') return `${String(item.name)}:${value}`;
	if (item.name === 'style') return value;
	if (['fill', 'stroke', 'color'].includes(String(item.name)))
		return `${String(item.name)}:${value}`;
	return undefined;
}

/** Standard CSS named paints, including names that do not occur in the current palette. */
const namedCssColors = new RegExp(
	'(?<![\\w-])(?:' +
		'aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen' +
		')(?![\\w-])',
	'i'
);
