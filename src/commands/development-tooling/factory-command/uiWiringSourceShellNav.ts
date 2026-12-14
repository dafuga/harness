import type { AST } from 'svelte/compiler';
import { isSafePlainRoute } from './uiWiringDraft';
import { literal } from './uiWiringSourceAst';
import { mark } from './uiWiringSourceActions';
import {
	childSourceSafelyGuardsHrefProp,
	extractUnchangedPlannedHrefField,
	isHarmlessEmptyHrefAttr
} from './uiWiringSafeComponentHref';
import type { EachAliasBinding, ShellNavConstInfo } from './uiWiringSource.types';

const BROKEN_TEXT_RE = /\[object\s+[A-Z]\w*\]|\(\s*[^)]*\s*\)\s*\=\>|\bfunction\s*[A-Za-z_$]*\s*\(/;
const SKIP_KEYS = new Set(['loc', 'metadata', 'parent']);

export const DISALLOWED_GLUE_TYPES = new Set([
	'OnDirective',
	'SpreadAttribute',
	'BindDirective',
	'UseDirective',
	'CallExpression',
	'AssignmentExpression',
	'ArrowFunctionExpression',
	'HtmlTag',
	'SvelteElement',
	'ImportExpression',
	'NewExpression',
	'SvelteWindow',
	'SvelteBody',
	'SvelteDocument',
	'SvelteComponent',
	'ConstTag',
	'SnippetBlock',
	'FunctionExpression',
	'AwaitExpression',
	'TaggedTemplateExpression'
]);

function extractShellNavName(
	expr: Record<string, unknown> | undefined,
	shellNavConsts: ReadonlyMap<string, ShellNavConstInfo>,
	safeCalls: Set<object>
): string {
	if (expr?.type === 'Identifier' && typeof expr.name === 'string') return expr.name;
	const callee = expr?.callee as Record<string, unknown> | undefined;
	const obj = callee?.object as Record<string, unknown> | undefined;
	const prop = callee?.property as Record<string, unknown> | undefined;
	const args = expr?.arguments as Array<Record<string, unknown>> | undefined;
	if (
		expr?.type === 'CallExpression' &&
		callee?.type === 'MemberExpression' &&
		obj?.type === 'Identifier' &&
		prop?.name === 'slice' &&
		Array.isArray(args) &&
		args.every((a) => a?.type === 'Literal' && typeof a.value === 'number')
	) {
		const navName = String(obj.name ?? '');
		if (shellNavConsts.has(navName)) safeCalls.add(expr);
		return navName;
	}
	return '';
}

function recordShellSvgIcons(
	n: Record<string, unknown>,
	alias: string,
	safeHtmlTags: Set<object>
): void {
	const frag = n.fragment as { nodes?: Array<Record<string, unknown>> } | undefined;
	for (const ch of frag?.nodes ?? []) {
		if (ch?.type !== 'HtmlTag') continue;
		const ex = ch.expression as Record<string, unknown> | undefined;
		const obj = ex?.object as Record<string, unknown> | undefined;
		const prop = ex?.property as Record<string, unknown> | undefined;
		if (ex?.type === 'MemberExpression' && obj?.type === 'Identifier' && obj.name === alias && prop?.name === 'icon') {
			safeHtmlTags.add(ch);
		}
	}
}

export function collectShellNavLoops(
	fragment: AST.Fragment,
	shellNavConsts: ReadonlyMap<string, ShellNavConstInfo>,
	safeCalls: Set<object>,
	safeHtmlTags: Set<object>,
	shellNavAnchors: Map<object, readonly string[]>
): void {
	const visit = (node: unknown, activeNav?: { alias: string; hrefs: string[]; hasSafeSvgIcons: boolean }): void => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const item of node) visit(item, activeNav);
			return;
		}
		const n = node as Record<string, unknown>;
		if (n.type === 'EachBlock') {
			const navName = extractShellNavName(n.expression as Record<string, unknown> | undefined, shellNavConsts, safeCalls);
			const navEntry = shellNavConsts.get(navName);
			const ctx = n.context as Record<string, unknown> | undefined;
			const alias = ctx?.type === 'Identifier' ? String(ctx.name) : '';
			if (navEntry && alias) {
				visit(n.body, { alias, ...navEntry });
				return;
			}
		}
		if (activeNav && n.type === 'RegularElement' && n.name === 'a' && Array.isArray(n.attributes)) {
			const hrefAttr = (n.attributes as Array<Record<string, unknown>>).find((a) => a.type === 'Attribute' && a.name === 'href');
			const val = (hrefAttr ? (Array.isArray(hrefAttr.value) ? hrefAttr.value[0] : hrefAttr.value) : undefined) as Record<string, unknown> | undefined;
			const ex = val?.type === 'ExpressionTag' ? (val.expression as Record<string, unknown>) : undefined;
			const obj = ex?.object as Record<string, unknown> | undefined;
			const prop = ex?.property as Record<string, unknown> | undefined;
			if (ex?.type === 'MemberExpression' && obj?.type === 'Identifier' && obj.name === activeNav.alias && prop?.name === 'href') {
				shellNavAnchors.set(n, activeNav.hrefs);
			}
		}
		if (activeNav?.hasSafeSvgIcons && n.type === 'RegularElement' && n.name === 'svg') {
			recordShellSvgIcons(n, activeNav.alias, safeHtmlTags);
		}
		for (const [k, v] of Object.entries(n)) {
			if (!SKIP_KEYS.has(k)) visit(v, activeNav);
		}
	};
	visit(fragment);
}

export function checkFragmentBrokenText(
	nodes: Array<Record<string, unknown>>,
	nonScalar: ReadonlyMap<string, string>,
	actionProps: ReadonlySet<string>,
	issues: string[]
): void {
	for (const child of nodes) {
		if (child?.type === 'Text' && typeof child.data === 'string' && BROKEN_TEXT_RE.test(child.data)) {
			issues.push('Broken rendered text in template (contains [object Object] or function source); render real scalar fields instead');
		}
		const expr = child?.type === 'ExpressionTag' ? (child.expression as Record<string, unknown>) : undefined;
		if (expr?.type === 'Literal' && typeof expr.value === 'string' && BROKEN_TEXT_RE.test(expr.value)) {
			issues.push('Broken rendered text in template (contains [object Object] or function source); render real scalar fields instead');
		}
		if (expr?.type === 'Identifier') {
			const name = String(expr.name ?? '');
			if (nonScalar.has(name)) issues.push('Direct text rendering of non-scalar field ' + name);
			if (actionProps.has(name)) {
				issues.push(`Action prop rendered as text (${name} prints function source like "() => {}"); bind actions only to onclick, never inside {${name}} text`);
			}
		}
	}
}

export function checkComponentHrefAttr(
	name: string,
	attrs: AST.Attribute[],
	plannedRouteHrefs: ReadonlySet<string>,
	routes: Map<string, string[]>,
	seen: Set<string>,
	issues: string[],
	options?: {
		childPath?: string;
		planKind?: string;
		expectedFields?: ReadonlySet<string>;
		eachAliases?: ReadonlyMap<string, EachAliasBinding>;
		lockedChildSources?: ReadonlyMap<string, string>;
	}
): void {
	const compHrefAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'href');
	if (!compHrefAttr || isHarmlessEmptyHrefAttr(compHrefAttr)) return;
	const compHref = literal(compHrefAttr);
	if (!compHref) {
		const plannedRoot =
			options?.planKind === 'component' && options.expectedFields
				? extractUnchangedPlannedHrefField(compHrefAttr, options.expectedFields, options.eachAliases)
				: undefined;
		const childSource = options?.childPath ? options.lockedChildSources?.get(options.childPath) : undefined;
		if (plannedRoot && childSource && childSourceSafelyGuardsHrefProp(childSource, 'href')) {
			seen.add('field ' + plannedRoot);
			return;
		}
		const hint =
			options?.planKind === 'component'
				? 'pass a literal planned route string (e.g. href="/tasks"), null/undefined/"", a recognized row link, or pass a planned field prop unchanged (href={href}, href={action.href} inside #each over a planned field, or href={actions[0]?.href}) to a locked child component whose source guards href with the safe allow-list'
				: 'pass a literal planned route string (e.g. href="/tasks"), null/undefined/"", or a recognized row link';
		issues.push(`Unsafe dynamic href prop passed to ${name}; ${hint}`);
	} else if (isSafePlainRoute(compHref, plannedRouteHrefs) && routes.get(compHref)?.length) {
		mark(seen, routes.get(compHref)!.shift()!, issues);
	}
}

export function isPageHeadingTitleEmpty(attrs: AST.Attribute[]): boolean {
	const titleAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'title');
	if (!titleAttr || !Array.isArray(titleAttr.value)) return false;
	if (titleAttr.value.length === 0) return true;
	return (
		titleAttr.value.length === 1 &&
		titleAttr.value[0]?.type === 'Text' &&
		!String((titleAttr.value[0] as { data?: string }).data ?? '').trim()
	);
}
