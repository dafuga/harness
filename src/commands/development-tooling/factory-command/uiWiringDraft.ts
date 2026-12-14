// @harness-uid u_kw7hf3onif
import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';
import { z } from 'zod';
import { uiInstance } from './factoryUiProps';
import { propsDeclaration } from '../../../services/development-tooling/source-index-service/componentSyntax';
import {
	approvedCatalogComponents,
	matchCatalogImport,
	usedCatalogComponents
} from './uiWiringComposition';
import type { wiring } from './uiWiringPlan';

// Visual page contracts precede runtime callbacks. Shared primitives have their own
// pinned API. Page and tile prop names may repeat across the composed page.
function typeOnlyImport(s: ts.ImportDeclaration) {
	const clause = s.importClause;
	if (!clause || clause.name) return false;
	if (clause.isTypeOnly) return true;
	const list = clause.namedBindings;
	return (
		!!list &&
		ts.isNamedImports(list) &&
		list.elements.length > 0 &&
		list.elements.every((e) => e.isTypeOnly)
	);
}
function scriptDetails(source: string, path: string, target: string) {
	const file = uiInstance(source);
	const imported = new Set<string>();
	if (!file) return { props: [] as string[], imported };
	const allowed = approvedCatalogComponents(target);
	for (const s of file.statements) {
		if (!ts.isImportDeclaration(s) || typeOnlyImport(s)) continue;
		const match = matchCatalogImport(s, path, allowed);
		if (!match || imported.has(match.name)) return undefined;
		imported.add(match.name);
	}
	const d = propsDeclaration(file);
	if (!d) return { props: [] as string[], imported };
	if (!ts.isObjectBindingPattern(d.name)) throw Error();
	return { props: d.name.elements.map((e) => (e.propertyName ?? e.name).getText()), imported };
}
export function isSafePlainRoute(value: string, plannedRoutes?: ReadonlySet<string>): boolean {
	if (value.includes('?') && plannedRoutes?.has(value)) {
		const parts = value.split('?');
		if (parts.length !== 2) return false;
		const [pathPart, queryPart] = parts;
		return (
			isSafePlainRoute(pathPart) &&
			Boolean(queryPart) &&
			queryPart.split('&').every((pair) => /^[a-z0-9_-]+=[a-z0-9_-]+$/i.test(pair))
		);
	}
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
	const details = scriptDetails(source, path, plan.target);
	if (!details)
		return ['Unexpected runtime import. Inline the visual markup and use import type only.'];
	if (isShared(approved, plan, path)) return [];
	const known = new Set(plan.bindings.map((b) => b.prop));
	const issues = details.props.filter((key) => !known.has(key)).map((key) => 'Unmapped prop ' + key);
	const used = usedCatalogComponents(doc.fragment, walk);
	for (const name of details.imported)
		if (!used.has(name)) issues.push('Unused catalog component import ' + name);
	const declared = new Set(plan.bindings.map((b) => b.kind + ' ' + b.prop));
	const plannedRoutes = new Set(
		plan.bindings
			.filter((b) => b.component === path && b.kind === 'route')
			.map((b) => b.route ?? b.step)
	);
	walk(doc.fragment, (n) => {
		if (n.type === 'Component' && !details.imported.has(String(n.name ?? '')))
			issues.push('Undeclared component ' + String(n.name ?? ''));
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
