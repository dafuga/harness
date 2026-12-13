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
export function isSafePlainRoute(value: string) {
	if (!/^\/[A-Za-z0-9\-._~:\/]*$/.test(value) || value.includes('//')) return false;
	const parts = value.split('/').slice(1);
	return parts.every((seg, i) =>
		seg === '.' || seg === '..' ? false : seg === '' ? i === parts.length - 1 : true
	);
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
	walk(doc.fragment, (n) => {
		if (
			['SpreadAttribute', 'OnDirective', 'HtmlTag', 'UseDirective', 'SvelteElement'].includes(
				String(n.type)
			)
		)
			issues.push('Undeclared dynamic wiring');
		if (n.type !== 'RegularElement') return;
		const el = n as unknown as AST.RegularElement;
		const attrs = el.attributes.filter((a) => a.type === 'Attribute');
		const get = (key: string) => literal(attrs.find((a) => a.name === key));
		const action = get('data-action'),
			field = get('data-field');
		const control = [
			tags.includes(el.name),
			roles.includes(get('role')),
			attrs.some((a) => a.name.startsWith('on'))
		].some(Boolean);
		const href = get('href');
		const plainRoute =
			el.name === 'a' &&
			!action &&
			!attrs.some((a) => a.name.toLowerCase().startsWith('on')) &&
			attrs.some((a) => a.name === 'href') &&
			isSafePlainRoute(href) &&
			plannedRoutes.has(href);
		if (!plainRoute && (control || action) && !declared.has('action ' + action))
			issues.push('Undeclared action on ' + el.name);
		if (
			(field || ['input', 'select', 'textarea', 'output'].includes(el.name)) &&
			!declared.has('field ' + field)
		)
			issues.push('Undeclared field on ' + el.name);
	});
	return issues;
}
