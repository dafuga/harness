import type { parse } from 'svelte/compiler';

export interface ParsedCssDecl {
	prop: string;
	value: string;
}

export interface ParsedCssRule {
	selector: string;
	declarations: ParsedCssDecl[];
	inAtRule: boolean;
}

interface RootSignature {
	tags: Set<string>;
	classes: Set<string>;
	ids: Set<string>;
	hasDataPart: boolean;
}

function stripCssComments(css: string): string {
	return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseDeclarations(body: string): ParsedCssDecl[] {
	const out: ParsedCssDecl[] = [];
	for (const chunk of body.split(';')) {
		const trimmed = chunk.trim();
		if (!trimmed) continue;
		const colon = trimmed.indexOf(':');
		if (colon <= 0) continue;
		const prop = trimmed.slice(0, colon).trim().toLowerCase();
		const value = trimmed.slice(colon + 1).trim();
		if (prop && value) out.push({ prop, value });
	}
	return out;
}

/** Parse CSS into style rules, unwrapping @media/@container blocks without treating preludes as declarations. */
export function parseCssRules(css: string, inAtRule = false): ParsedCssRule[] {
	const clean = stripCssComments(css);
	const out: ParsedCssRule[] = [];
	let i = 0;
	const n = clean.length;
	while (i < n) {
		while (i < n && /[\s;]/.test(clean[i])) i++;
		if (i >= n) break;
		const open = clean.indexOf('{', i);
		const semi = clean.indexOf(';', i);
		if (semi >= 0 && (open < 0 || semi < open)) {
			i = semi + 1;
			continue;
		}
		if (open < 0) break;
		const prelude = clean.slice(i, open).trim();
		let depth = 1;
		let j = open + 1;
		while (j < n && depth > 0) {
			if (clean[j] === '{') depth++;
			else if (clean[j] === '}') depth--;
			j++;
		}
		const body = clean.slice(open + 1, j - 1);
		if (prelude.startsWith('@')) {
			if (/^@(?:media|container|supports|layer)\b/i.test(prelude)) {
				out.push(...parseCssRules(body, true));
			}
		} else if (prelude) {
			out.push({
				selector: prelude.replace(/\s+/g, ' '),
				declarations: parseDeclarations(body),
				inAtRule
			});
		}
		i = j;
	}
	return out;
}

function collectRootElements(nodes: unknown[] | undefined, sig: RootSignature): void {
	if (!Array.isArray(nodes)) return;
	for (const raw of nodes) {
		const node = raw as Record<string, unknown> | null;
		if (!node || typeof node !== 'object') continue;
		if (node.type === 'RegularElement' && typeof node.name === 'string') {
			sig.tags.add(node.name.toLowerCase());
			const attrs = Array.isArray(node.attributes) ? node.attributes : [];
			for (const a of attrs as Array<Record<string, unknown>>) {
				if (a.type === 'ClassDirective' && typeof a.name === 'string') {
					sig.classes.add(a.name);
					continue;
				}
				if (a.type !== 'Attribute' || typeof a.name !== 'string') continue;
				const val = Array.isArray(a.value)
					? a.value.map((v: Record<string, unknown>) => (typeof v.data === 'string' ? v.data : '')).join('')
					: '';
				if (a.name === 'class') {
					for (const cls of val.split(/\s+/)) if (cls) sig.classes.add(cls);
				} else if (a.name === 'id' && val.trim()) {
					sig.ids.add(val.trim());
				} else if (a.name === 'data-part') {
					sig.hasDataPart = true;
				}
			}
			continue;
		}
		if (node.type === 'IfBlock') {
			collectRootElements((node.consequent as { nodes?: unknown[] } | undefined)?.nodes, sig);
			collectRootElements((node.alternate as { nodes?: unknown[] } | undefined)?.nodes, sig);
		} else if (node.type === 'EachBlock') {
			collectRootElements((node.body as { nodes?: unknown[] } | undefined)?.nodes, sig);
		}
	}
}

function selectorMatchesRoot(selector: string, sig: RootSignature): boolean {
	for (const rawPart of selector.split(',')) {
		const part = rawPart.trim();
		if (!part || /:global\s*\(/i.test(part)) continue;
		// Any descendant/child/sibling combinator targets an inner element, not the component root.
		if (/[\s>+~]/.test(part.replace(/\[[^\]]*\]/g, ''))) continue;
		const stripped = part.replace(/:[a-z-]+(?:\([^)]*\))?/gi, '');
		if (!stripped) continue;
		if (sig.hasDataPart && /\[data-part/i.test(stripped)) return true;
		const withoutAttrs = stripped.replace(/\[[^\]]*\]/g, '');
		const idMatch = /#([A-Za-z0-9_-]+)/.exec(withoutAttrs);
		if (idMatch && sig.ids.has(idMatch[1])) return true;
		const classMatches = [...withoutAttrs.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1]);
		if (classMatches.length > 0 && classMatches.some((c) => sig.classes.has(c))) return true;
		const tagMatch = /^([a-z][a-z0-9]*)$/i.exec(withoutAttrs);
		if (tagMatch && sig.tags.has(tagMatch[1].toLowerCase())) return true;
	}
	return false;
}

const MAX_WIDTH_PAGE_PX_RE = /^(?:[6-9]\d{2}|[1-9]\d{3,})(?:\.\d+)?px$/i;
const VIEWPORT_FULL_H_RE = /\b100(?:vh|dvh)\b/i;

/** Run declaration-level CSS checks on non-shell components (ignoring comments, @media preludes, and custom props). */
export function checkComponentStaticCss(
	css: string,
	doc: ReturnType<typeof parse>,
	opts: { isComponentKind: boolean; isSharedComponent: boolean; isShell: boolean },
	issues: string[]
): void {
	const rules = parseCssRules(css);
	const rootSig: RootSignature = {
		tags: new Set<string>(),
		classes: new Set<string>(),
		ids: new Set<string>(),
		hasDataPart: false
	};
	collectRootElements((doc.fragment as { nodes?: unknown[] } | undefined)?.nodes, rootSig);
	const hasRoot = rootSig.tags.size > 0;

	if (opts.isComponentKind && !opts.isShell) {
		const sets100vh = rules.some((rule) =>
			rule.declarations.some(
				(d) => (d.prop === 'height' || d.prop === 'min-height') && VIEWPORT_FULL_H_RE.test(d.value)
			)
		);
		if (sets100vh) {
			issues.push(
				'Component sets 100vh/100dvh viewport height on a non-shell component; size the component to its own content height instead'
			);
		}
	}

	if (opts.isSharedComponent) {
		const rootRules = hasRoot ? rules.filter((r) => selectorMatchesRoot(r.selector, rootSig)) : rules;
		const rootAutoMargin = rootRules.some((r) =>
			r.declarations.some(
				(d) => /^margin(?:-inline|-left|-right)?$/.test(d.prop) && /\bauto\b/i.test(d.value)
			)
		);
		if (rootAutoMargin) {
			issues.push(
				'Shared component sets auto margins (e.g. margin: 0 auto); remove auto margins so the owning page controls alignment and width'
			);
		}
		const rootPageMaxWidth = rootRules.some((r) =>
			r.declarations.some((d) => d.prop === 'max-width' && MAX_WIDTH_PAGE_PX_RE.test(d.value.replace(/\s*!important$/i, '').trim()))
		);
		if (rootPageMaxWidth) {
			issues.push(
				'Shared component sets a page-level max-width (>=600px); remove page max-width and use width: 100% so the component fills its parent container'
			);
		}
		const hasRootWidth100 = rootRules.some(
			(r) =>
				!r.inAtRule &&
				r.declarations.some((d) => d.prop === 'width' && /^100%(?:\s*!important)?$/i.test(d.value))
		);
		if (!hasRootWidth100) {
			issues.push(
				'Shared component root CSS must set width: 100% so it fills its parent in block, flex-center, and grid-center containers'
			);
		}
	}

	if (!opts.isShell) {
		const redefined = [
			...new Set(
				rules.flatMap((r) => r.declarations.filter((d) => d.prop.startsWith('--hx-')).map((d) => d.prop))
			)
		];
		if (redefined.length) {
			issues.push(
				`Component redefines shared app tokens (${redefined.slice(0, 4).join(', ')}) in <style>; never redefine --hx-* tokens or literal colors for them — inherit them from the shared Hub stylesheet`
			);
		}
	}
}
