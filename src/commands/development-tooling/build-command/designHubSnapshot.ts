// @harness-uid u_kw7hf3onif
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { artboardViolations } from '../../../../packages/reports/src/utils/planning-collaboration/artboardViolations';
import postcss from 'postcss';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';

const slot = '<!-- COMPONENT -->';
const snapshot = z.object({
	revision: z.string().regex(/^[a-f0-9]{40}$/),
	tokens: z.string().min(1),
	css: z.string().min(1),
	frame: z.string().min(1)
});

function snapshotPage(target: string, input: Record<string, unknown>) {
	const name = target.replace(/[-_ ]/g, '');
	const placement = input['hub-slot'];
	const page = /quota|topbar|account|navbar|header/i.test(name) ? 'home' : 'tasks';
	if (placement === 'account') return 'home';
	if (placement === 'task-card') return 'tasks';
	if (placement !== undefined) throw new ExpectedCliError('Choose hub-slot account or task-card.');
	if (input['hub-build'] !== undefined) return page;
	if (!/\b(?:hub|task[-_ ]?(?:draft|reply))/i.test(target)) return undefined;
	if (
		input.kind !== 'component' &&
		!/(?:ring|badge|card|button|widget|pill|indicator|menu|chip|control|component|popover)/i.test(
			name
		)
	)
		return undefined;
	return page;
}
export function hubSnapshot(root: string, target: string, input: Record<string, unknown>) {
	const page = snapshotPage(target, input);
	if (!page) return undefined;
	const dir =
		process.env.HARNESS_HUB_DESIGN_DIR ?? resolve(realpathSync(root), '.cache/harness/hub-design');
	const data = readSnapshot(dir, page);
	const pin = input['hub-build'];
	if (
		pin !== undefined &&
		(typeof pin !== 'string' || !/^[a-f0-9]{11,40}$/.test(pin) || !data.revision.startsWith(pin))
	)
		throw new ExpectedCliError('Hub snapshot does not match the requested build commit.');
	return { ...data, page };
}
function readSnapshot(dir: string, page: string) {
	const path = resolve(dir, page + '.json');
	try {
		if (realpathSync(path) !== resolve(realpathSync(dir), page + '.json')) throw Error();
		const data = snapshot.parse(JSON.parse(readFileSync(path, 'utf8')));
		if (
			data.frame.split(slot).length !== 2 ||
			!['account-btn', 'sidebar', 'tabbar', 'chief-btn', 'fb-trigger'].every((mark) =>
				data.frame.includes(mark)
			)
		)
			throw Error();
		return data;
	} catch {
		throw new ExpectedCliError(
			'Missing or invalid Hub ' +
				page +
				' snapshot. Run node --experimental-strip-types scripts/snapshot-hub-design.ts <trusted-staged-build> <full-revision> first.'
		);
	}
}
type Snapshot = NonNullable<ReturnType<typeof hubSnapshot>>;

export function snapshotInstructions(data: Snapshot) {
	const where =
		data.page === 'home'
			? 'in the Home top bar immediately before Account (44px control, place panels below the two-row phone header at 116px and desktop header at 64px)'
			: 'as one card in the Tasks board To do column (fit the available column width)';
	const names = [
		...new Set(data.tokens.match(/--hx-(?:color|type-size|font-family|style-weight)-[\w-]+(?=:)/g))
	];
	return (
		'The command inserts your component ' +
		where +
		'. Return a full HTML document with title, charset, viewport and exactly one main containing ONLY the component. No page, shell, navigation or global styles. Use main and descendants in head styles. Use only var(--hx-...) for colors, font families, sizes and weights. Inherit body type. Use the cream background, surface-card, primary-gold accent and primary-gold-ink contrast. Reserve primary-gold-ink for text on gold fills. Use text for regular labels in both themes. Never define tokens. No scripts or external resources. Tokens: ' +
		names.join(', ')
	);
}

function reject(reason: string): never {
	throw Object.assign(new Error('Hub self-check: ' + reason), { code: 'SELF_CHECK_NOT_CLEAN' });
}

function declaration(property: string, value: string, tokens: string) {
	const prop = property.toLowerCase();
	if (
		prop.startsWith('--') ||
		/[\\#]|(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color|color-mix|url|attr|light-dark)\s*\(/i.test(
			value
		)
	)
		reject(property + ' must use Hub tokens');
	if (value.includes('TOKEN')) reject('invalid token');
	const raw = value.replace(/var\((--hx-[\w-]+)\)/g, (_, key: string) => {
		if (!tokens.includes(key + ':')) reject('unknown ' + key);
		return 'TOKEN';
	});
	if (/var\s*\(/i.test(raw)) reject('unknown variable or fallback');
	checkType(prop, value, raw);
	checkColor(prop, value, raw);
}
function checkType(prop: string, value: string, raw: string) {
	const type = (
		{
			'font-family': 'font-family',
			'font-size': 'type-size',
			'font-weight': 'style-weight'
		} as Record<string, string>
	)[prop];
	if (
		type &&
		!['inherit', 'var(--hx-' + type + '-'].some(
			(prefix) => value.startsWith(prefix) && /^(?:inherit|TOKEN)$/.test(raw)
		)
	)
		reject('off-scale ' + prop);
	if (prop === 'font' && value !== 'inherit') reject('use individual Hub font tokens');
}
function checkColor(prop: string, value: string, raw: string) {
	if (
		/color|background|border|outline|shadow|fill|stroke|decoration|caret|column-rule/i.test(prop)
	) {
		const rest = raw
			.replace(
				/\b(?:TOKEN|transparent|currentcolor|none|solid|dashed|dotted|double|inherit|inset|auto|hidden|normal|no-repeat|center|cover|contain|underline|round|butt|square|all)\b/gi,
				''
			)
			.replace(/[-+.\d]+(?:px|rem|em|%|deg)?/gi, '');
		if (
			/[a-z]/i.test(rest) ||
			(/var\(--hx-(?!color-)/.test(value) && /color|fill|stroke$/.test(prop))
		)
			reject('off-palette ' + prop);
	}
}

function checkStyles(main: string, css: string, tokens: string) {
	if (
		/<\/?(?:style|script|link|nav|iframe|font|animate|set)\b|\son\w+\s*=|\\|\/\*/i.test(main + css)
	)
		reject('unexpected component markup');
	const inline = [
		...main.matchAll(
			/\s(style|fill|stroke|color|bgcolor|font-family|font-size|font-weight)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi
		)
	];
	for (const [, prop, a, b, c] of inline) {
		const value = a ?? b ?? c;
		if (value.includes('&')) reject('encoded style');
		if (prop.toLowerCase() === 'style') css += '\nx{' + value + '}';
		else declaration(prop, value, tokens);
	}
	const rules = postcss.parse(css);
	rules.walkAtRules((rule) => {
		if (!['media', 'container', 'supports'].includes(rule.name))
			reject('unsupported @' + rule.name);
	});
	rules.walkDecls((d) => declaration(d.prop, d.value, tokens));
}

function shellStyle(data: Snapshot) {
	return (
		data.tokens +
		'\n' +
		data.css +
		'\nbody{margin:0}.design-component{min-width:0;font-family:var(--hx-font-family-body);font-size:var(--hx-type-size-md);color:var(--hx-color-text)}.design-component :is(button,input,textarea,select){font:inherit;color:inherit}'
	);
}
export function frameSnapshot(data: Snapshot, head: string, body: string, css: string) {
	const frame = data.frame.replace(
		slot,
		() => '<div class="design-component">' + body.trim() + '</div><!-- END COMPONENT -->'
	);
	return `<!doctype html><html lang="en" data-theme="light"><head>${head}<style data-hub="${data.revision}">${shellStyle(data)}</style><style>@scope (.design-component){${css}}</style></head><body>${frame}</body></html>`;
}
function validMain(main: string) {
	return (
		/^<main\b[^>]*>[\s\S]+<\/main>$/i.test(main) &&
		main.match(/<main\b/gi)?.length === 1 &&
		!!main.replace(/<[^>]+>/g, '').trim()
	);
}
function extract(html: string, pattern: RegExp) {
	const match = html.match(pattern);
	if (!match) reject('missing component frame');
	return match[1];
}
export function checkSnapshot(data: Snapshot, html: string) {
	const main = extract(
		html,
		/<div class="design-component">([\s\S]*?)<\/div><!-- END COMPONENT -->/
	);
	const head = extract(html, /<head>([\s\S]*?)<style data-hub=/);
	const css = extract(html, /<style>@scope \(\.design-component\)\{([\s\S]*?)\}<\/style>/);
	if (
		!validMain(main) ||
		artboardViolations(html).length > 0 ||
		/<(?:style|link|script|body)\b/i.test(head) ||
		html !== frameSnapshot(data, head, main, css)
	)
		reject('missing component or changed live frame');
	try {
		checkStyles(main, css, data.tokens);
	} catch (error) {
		if (error instanceof postcss.CssSyntaxError) reject('invalid CSS');
		throw error;
	}
}
