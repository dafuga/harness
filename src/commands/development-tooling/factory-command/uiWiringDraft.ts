// @harness-uid u_kw7hf3onif
import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';
import { z } from 'zod';
import { uiInstance } from './factoryUiProps';
import { propsDeclaration } from '../../../services/development-tooling/source-index-service/componentSyntax';
import type { wiring } from './uiWiringPlan';

// Visual page contracts precede runtime callbacks. Shared primitives have their own
// pinned API. Page and tile prop names may repeat across the composed page.
function runtimeImport(s: ts.Statement) {
	if (!ts.isImportDeclaration(s)) return false;
	const clause = s.importClause;
	if (!clause || clause.name) return true;
	if (clause.isTypeOnly) return false;
	const list = clause.namedBindings;
	return (
		!list ||
		!ts.isNamedImports(list) ||
		!list.elements.length ||
		list.elements.some((e) => !e.isTypeOnly)
	);
}
function fields(source: string) {
	const file = uiInstance(source);
	const d = file && propsDeclaration(file);
	if (file?.statements.some(runtimeImport)) return undefined;
	if (!d) return [];
	if (!ts.isObjectBindingPattern(d.name)) throw Error();
	return d.name.elements.map((e) => (e.propertyName ?? e.name).getText());
}
function isAllowedSegment(seg: string, index: number, total: number) {
	if (seg === '.' || seg === '..') return false;
	if (seg === '') return index === total - 1;
	return true;
}
export function isSafePlainRoute(value: string) {
	if (!/^\/[A-Za-z0-9\-._~:/]*$/.test(value) || value.includes('//')) return false;
	const parts = value.split('/').slice(1);
	return parts.every((seg, i) => isAllowedSegment(seg, i, parts.length));
}
const shared = z.object({ shared: z.array(z.object({ path: z.string().optional() })) });
const tags = ['a', 'button', 'input', 'textarea', 'select', 'form', 'summary'];
const roles = [
	'button',
	'link',
	'tab',
	'switch',
	'checkbox',
	'radio',
	'menuitem',
	'slider',
	'option'
];
function isShared(approved: unknown, plan: z.infer<typeof wiring>, path: string) {
	return (
		shared.parse(approved).shared.some((s) => s.path === path) &&
		!plan.bindings.some((b) => b.component === path)
	);
}
type DraftWalkContext = {
	issues: string[];
	declared: Set<string>;
	plannedRoutes: Set<string>;
	literal: (attr: AST.Attribute | undefined) => string;
};
const dynamicTypes = new Set([
	'SpreadAttribute',
	'OnDirective',
	'HtmlTag',
	'UseDirective',
	'SvelteElement'
]);
function isDraftControl(el: AST.RegularElement, ctx: DraftWalkContext) {
	const attrs = el.attributes.filter((a) => a.type === 'Attribute');
	return [
		tags.includes(el.name),
		roles.includes(ctx.literal(attrs.find((a) => a.name === 'role'))),
		attrs.some((a) => a.name.startsWith('on'))
	].some(Boolean);
}
function isPlainRoute(el: AST.RegularElement, action: string, ctx: DraftWalkContext) {
	if (el.name !== 'a') return false;
	const attrs = el.attributes.filter((a) => a.type === 'Attribute');
	const get = (key: string) => ctx.literal(attrs.find((a) => a.name === key));
	return (
		!action &&
		!attrs.some((a) => a.name.toLowerCase().startsWith('on')) &&
		attrs.some((a) => a.name === 'href') &&
		isSafePlainRoute(get('href')) &&
		ctx.plannedRoutes.has(get('href'))
	);
}
function checkElement(el: AST.RegularElement, ctx: DraftWalkContext) {
	const attrs = el.attributes.filter((a) => a.type === 'Attribute');
	const get = (key: string) => ctx.literal(attrs.find((a) => a.name === key));
	const action = get('data-action');
	const field = get('data-field');
	if (!isPlainRoute(el, action, ctx) && (isDraftControl(el, ctx) || action)) {
		if (!ctx.declared.has('action ' + action)) ctx.issues.push('Undeclared action on ' + el.name);
	}
	if (
		(field || ['input', 'select', 'textarea', 'output'].includes(el.name)) &&
		!ctx.declared.has('field ' + field)
	)
		ctx.issues.push('Undeclared field on ' + el.name);
}
function checkDraftNode(n: Record<string, unknown>, ctx: DraftWalkContext) {
	if (dynamicTypes.has(String(n.type))) ctx.issues.push('Undeclared dynamic wiring');
	if (n.type !== 'RegularElement') return;
	checkElement(n as unknown as AST.RegularElement, ctx);
}
export function draftBindings(
	source: string,
	path: string,
	plan: z.infer<typeof wiring>,
	{
		approved,
		walk,
		literal
	}: {
		approved: unknown;
		walk: (value: unknown, visit: (node: Record<string, unknown>) => void) => void;
		literal: (attr: AST.Attribute | undefined) => string;
	}
) {
	const doc = parse(source, { modern: true });
	if (doc.module) return ['Unexpected module script. Use only an instance script.'];
	if (/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|import)\s*\(/.test(source))
		return ['Hand-written network call or dynamic import. Use pinned props only.'];
	const props = fields(source);
	if (!props)
		return ['Unexpected runtime import. Inline the visual markup and use import type only.'];
	if (isShared(approved, plan, path)) return [];
	const known = new Set(plan.bindings.map((b) => b.prop));
	const issues = props.filter((key) => !known.has(key)).map((key) => 'Unmapped prop ' + key);
	const declared = new Set(plan.bindings.map((b) => b.kind + ' ' + b.prop));
	const plannedRoutes = new Set(
		plan.bindings
			.filter((b) => b.component === path && b.kind === 'route')
			.map((b) => b.route ?? b.step)
	);
	const ctx: DraftWalkContext = { issues, declared, plannedRoutes, literal };
	walk(doc.fragment, (n) => checkDraftNode(n, ctx));
	return issues;
}
