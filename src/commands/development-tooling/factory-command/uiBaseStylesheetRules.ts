import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { styleFiles } from './factoryUiStylesheet';

const cachedRules = new Map<string, string[]>();

function stripCssComments(css: string): string {
	return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Extract top-level rules outside @media/@supports blocks. */
function topLevelRules(css: string): Array<{ selector: string; body: string }> {
	const clean = stripCssComments(css);
	const out: Array<{ selector: string; body: string }> = [];
	let i = 0;
	const n = clean.length;
	while (i < n) {
		while (i < n && /\s/.test(clean[i])) i++;
		if (i >= n) break;
		const open = clean.indexOf('{', i);
		if (open < 0) break;
		const selector = clean.slice(i, open).trim();
		let depth = 1;
		let j = open + 1;
		while (j < n && depth > 0) {
			if (clean[j] === '{') depth++;
			else if (clean[j] === '}') depth--;
			j++;
		}
		const body = clean.slice(open + 1, j - 1).trim();
		if (selector && !selector.startsWith('@')) {
			out.push({ selector: selector.replace(/\s+/g, ' '), body: body.replace(/\s+/g, ' ') });
		}
		i = j;
	}
	return out;
}

const BARE_ELEMENT_LIST_RE = /^[a-z][a-z0-9]*(?:\s*,\s*[a-z][a-z0-9]*)*$/i;

/** Read bare element CSS rules directly from the base stylesheets loaded under generated pages. */
export function readBaseElementStyleRules(root = process.cwd()): string[] {
	const hit = cachedRules.get(root);
	if (hit) return hit;
	const files = styleFiles(false, false).filter((f) => f.endsWith('.css'));
	const rules: string[] = [];
	for (const rel of files) {
		const abs = join(root, rel);
		if (!existsSync(abs)) continue;
		const css = readFileSync(abs, 'utf8');
		const name = basename(rel);
		for (const rule of topLevelRules(css)) {
			if (!BARE_ELEMENT_LIST_RE.test(rule.selector)) continue;
			rules.push(`${name}: ${rule.selector} { ${rule.body} }`);
		}
	}
	cachedRules.set(root, rules);
	return rules;
}

/** Format extracted base element stylesheet rules for the first code-part prompt. */
export function baseElementRulesPromptLines(root = process.cwd()): string {
	const rules = readBaseElementStyleRules(root);
	if (!rules.length) return '';
	return [
		'Base stylesheet element rules loaded under every generated page (extracted from the repo CSS; override explicitly in the owning component <style> when your layout differs):',
		...rules.map((r) => `- ${r}`),
		'IMPORTANT: Because design-1.css sets `dl { display: grid; grid-template-columns: 100px 1fr; }`, any component rendering a `<dl>` MUST explicitly set `grid-template-columns` (e.g. `grid-template-columns: minmax(0, 1fr)`) or a non-grid display (`display: flex` or `display: block`) on that `<dl>` inside the component that owns it. Never use `:global(...) !important` in a page to override a child component built in the same run.'
	].join('\n');
}

function extractStyleBlocks(source: string): string {
	return [...source.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi)]
		.map((m) => m[1] ?? '')
		.join('\n');
}

function stripScriptAndStyle(source: string): string {
	return source
		.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi, '')
		.replace(/<style(?:\s[^>]*)?>[\s\S]*?<\/style>/gi, '');
}

function selectorMatchesDl(selector: string, classes: Set<string>, id: string | null): boolean {
	for (const rawPart of selector.split(',')) {
		const part = rawPart.trim();
		if (!part || /:global\s*\(/i.test(part)) continue;
		const tail = part.split(/[\s>+~]+/).pop() ?? '';
		if (!tail) continue;
		const base = tail.replace(/:[a-z-]+(?:\([^)]*\))?/gi, '');
		if (/^dl$/i.test(base)) return true;
		if (id && base === `#${id}`) return true;
		for (const cls of classes) {
			if (base === `.${cls}` || base.toLowerCase() === `dl.${cls.toLowerCase()}` || base.includes(`.${cls}`)) {
				return true;
			}
		}
	}
	return false;
}

/** Fail in code-part when a component renders <dl> without overriding design-1.css's 100px 1fr grid. */
export function checkDlBaseStyleOverride(path: string, content: string): string[] {
	const template = stripScriptAndStyle(content);
	const dlTags = [...template.matchAll(/<dl(\s[^>]*)?>/gi)];
	if (!dlTags.length) return [];
	const rules = topLevelRules(extractStyleBlocks(content));
	const issues: string[] = [];
	for (const match of dlTags) {
		const attrs = match[1] ?? '';
		const clsAttr = /\bclass\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? '';
		const classes = new Set(clsAttr.split(/\s+/).filter(Boolean));
		for (const dyn of attrs.matchAll(/\bclass:([A-Za-z0-9_-]+)/g)) classes.add(dyn[1]);
		const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? null;
		const overrides = rules.some((rule) => {
			if (!selectorMatchesDl(rule.selector, classes, id)) return false;
			const setsColumns = /\bgrid-template-columns\s*:/i.test(rule.body);
			const setsNonGridDisplay = /\bdisplay\s*:\s*(?:block|flex|inline-flex|inline-block|contents|none)\b/i.test(
				rule.body
			);
			return setsColumns || setsNonGridDisplay;
		});
		if (!overrides) {
			const label = classes.size ? `.${[...classes].join('.')}` : id ? `#${id}` : '<dl>';
			issues.push(
				`${path} — <dl> (${label}) does not override base design-1.css rule "dl { display: grid; grid-template-columns: 100px 1fr; }", which traps rows in a 100px column; set grid-template-columns (e.g. grid-template-columns: minmax(0, 1fr)) or display: flex / display: block on the <dl> selector in this component.`
			);
		}
	}
	return issues;
}

function collectComponentClasses(content: string): Set<string> {
	const out = new Set<string>();
	const template = stripScriptAndStyle(content);
	for (const m of template.matchAll(/\bclass\s*=\s*["']([^"']+)["']/gi)) {
		for (const c of m[1].split(/\s+/)) if (c) out.add(c);
	}
	for (const m of template.matchAll(/\bclass:([A-Za-z0-9_-]+)/g)) out.add(m[1]);
	return out;
}

/** Refuse :global(...) !important rules in a page when targeting a child component built in the same run. */
export function checkGlobalImportantChildOverride(
	files: readonly { path: string; content: string }[]
): string[] {
	const children = files.filter((f) => !f.path.includes('/pages/') && !/Page\.svelte$/i.test(f.path));
	if (!children.length) return [];
	const childClasses = new Map<string, string>();
	for (const child of children) {
		for (const cls of collectComponentClasses(child.content)) {
			if (!childClasses.has(cls)) childClasses.set(cls, child.path);
		}
	}
	const issues: string[] = [];
	for (const file of files) {
		const isPage = file.path.includes('/pages/') || /Page\.svelte$/i.test(file.path);
		if (!isPage) continue;
		for (const rule of topLevelRules(extractStyleBlocks(file.content))) {
			if (!/:global\s*\(/i.test(rule.selector) || !/!important\b/i.test(rule.body)) continue;
			const globalMatches = [...rule.selector.matchAll(/:global\s*\(([^)]+)\)/gi)];
			for (const gm of globalMatches) {
				const inner = gm[1] ?? '';
				const hitClasses = [...inner.matchAll(/\.([A-Za-z0-9_-]+)/g)]
					.map((m) => m[1])
					.filter((cls) => childClasses.has(cls));
				const targetChild = hitClasses.length
					? childClasses.get(hitClasses[0])!
					: /\b(?:dl|dt|dd|article)\b/i.test(inner)
						? children[0].path
						: null;
				if (targetChild) {
					issues.push(
						`${file.path} — Refused :global(${inner.trim()}) with !important targeting child component ${targetChild} built in the same run; fix the CSS directly in ${targetChild} instead.`
					);
					break;
				}
			}
		}
	}
	return issues;
}
