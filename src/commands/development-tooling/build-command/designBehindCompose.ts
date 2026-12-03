// @harness-uid u_kw7hf3onif

/** Every class of the page behind is renamed with this, so no rule of the dialog reaches it. */
const classPrefix = 'bh-';
const behindRoot = '[data-behind]';
/** The layers the command owns: the page fills the artboard, the scrim dims it, both under the dialog. */
const frameCss =
	'body{isolation:isolate}' +
	'[data-behind]{position:fixed;inset:0;z-index:-2;overflow:hidden}' +
	'[data-scrim]{position:fixed;inset:0;z-index:-1;--behind-scrim:rgb(0 0 0/0.45);background:var(--behind-scrim)}';
const keyframeSteps = /^\s*(?:from|to|[\d.]+%)(?:\s*,\s*(?:from|to|[\d.]+%))*\s*$/i;
const rootPart = /^(?::root|html|body)(?![\w-])((?:\[[^\]]*\])*)(\s*)/i;

/** A selector list apart at its top-level commas, never inside :is(), :not() or an attribute. @pure */
function selectorList(prelude: string): string[] {
	const parts: string[] = [];
	let depth = 0,
		from = 0;
	for (let i = 0; i < prelude.length; i++) {
		const sign = prelude[i];
		if (sign === '(' || sign === '[') depth++;
		else if (sign === ')' || sign === ']') depth--;
		else if (sign === ',' && depth === 0) {
			parts.push(prelude.slice(from, i));
			from = i + 1;
		}
	}
	return [...parts, prelude.slice(from)];
}

/**
 * One selector of the page behind, held inside its layer: the document root and body become the
 * layer itself (a theme attribute stays on the real root), anything else a descendant of it.
 * @pure
 */
function scopedSelector(selector: string): string {
	const own = selector.trim().replace(/\.(-?[_a-z][\w-]*)/gi, '.' + classPrefix + '$1');
	let rest = own,
		theme = '',
		apart = false,
		rooted = false;
	for (let part = rootPart.exec(rest); part; part = rootPart.exec(rest)) {
		rooted = true;
		theme += part[1];
		apart = part[2].length > 0;
		rest = rest.slice(part[0].length);
	}
	if (!rooted) return behindRoot + ' ' + own;
	return (theme ? ':root' + theme + ' ' : '') + behindRoot + (apart && rest ? ' ' : '') + rest;
}

/**
 * The styles of the page behind, each rule held inside its layer and each class renamed, so they
 * style nothing of the dialog and the dialog's rules style nothing of the page. @pure
 */
export function scopedCss(css: string): string {
	return css
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/@(?:charset|import|namespace)[^;{]*;/gi, '')
		.replace(/(^|[{}])([^{}@;]+)\{/g, (_, before: string, prelude: string) =>
			keyframeSteps.test(prelude)
				? before + prelude + '{'
				: before + selectorList(prelude).map(scopedSelector).join(',') + '{'
		);
}

/** The markup of the page behind with every class renamed as its styles are. @pure */
export function prefixedClasses(html: string): string {
	return html.replace(
		/\bclass\s*=\s*(["'])([\s\S]*?)\1/gi,
		(_, quote: string, names: string) =>
			'class=' +
			quote +
			names
				.split(/\s+/)
				.filter(Boolean)
				.map((name) => classPrefix + name)
				.join(' ') +
			quote
	);
}

/**
 * Lay an approved design behind a drawn dialog: its body in a layer that fills the artboard, a
 * scrim over it, and its styles held to that layer. The dialog's own document is kept as drawn,
 * the shared token block included.
 * @pure
 */
export function composeBehind(html: string, behind: string, page: string): string {
	const styles = [...behind.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
	const body = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(behind)?.[1] ?? '';
	const css =
		'\n/* The approved design of ' +
		page.replace(/[^\w -]/g, '') +
		', laid behind the dialog by harness design page. */\n' +
		scopedCss(styles.join('\n')) +
		'\n' +
		frameCss +
		'\n';
	const layers =
		'<div data-behind aria-hidden="true">' +
		prefixedClasses(body.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')) +
		'</div><div data-scrim></div>';
	// The token block the tool wrote is shared by every layout: the page's styles go in the
	// dialog's own style element, or in one of their own.
	const own = /<style(?![^>]*\bdata-design-tokens\b)[^>]*>[\s\S]*?(?=<\/style>)/i.exec(html);
	const end = own ? own.index + own[0].length : -1;
	const styled = own
		? html.slice(0, end) + css + html.slice(end)
		: html.replace(/<body[^>]*>/i, (open) => '<style>' + css + '</style>' + open);
	return styled.replace(/<body[^>]*>/i, (open) => open + layers);
}
