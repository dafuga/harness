// @harness-uid u_kw7hf3onif
import { checkPageBoundary } from './uiLayoutBoundary';
import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';
import { z } from 'zod';
import {
	approvedCatalogComponents,
	canonicalComponentPath,
	compositionSourceIssues,
	matchCatalogImport,
	usedCatalogComponents
} from './uiWiringComposition';
import { gallerySourceIssues } from './uiWiringGallery';
import { draftBindings, isSafePlainRoute } from './uiWiringDraft';
import { uiInstance } from './factoryUiProps';
import type { wiring } from './uiWiringPlan';

const wave = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1048576) }))
		.min(1)
		.max(100)
});
const control = new Set(['button', 'a', 'input', 'textarea', 'select', 'form', 'summary']);
const roles = new Set([
	'button',
	'link',
	'tab',
	'switch',
	'checkbox',
	'radio',
	'menuitem',
	'slider',
	'option'
]);
function propNames(s: ts.Statement) {
	if (
		!ts.isVariableStatement(s) ||
		s.declarationList.declarations.length !== 1 ||
		s.modifiers?.length
	)
		throw Error();
	const d = s.declarationList.declarations[0];
	if (d.initializer?.getText() !== '$props()' || !ts.isObjectBindingPattern(d.name)) throw Error();
	return d.name.elements.map((item) => {
		if (!ts.isIdentifier(item.name) || item.propertyName || item.dotDotDotToken || item.initializer)
			throw Error();
		return item.name.text;
	});
}
function typeOnly(s: ts.Statement) {
	if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) return true;
	if (!ts.isImportDeclaration(s)) return false;
	const specifier = s.moduleSpecifier.getText();
	if (!specifier.startsWith("'./") && !specifier.startsWith('"./')) return false;
	const clause = s.importClause;
	if (!clause || clause.name) return false;
	if (clause.isTypeOnly) return true;
	const list = clause.namedBindings;
	return (
		!!list &&
		ts.isNamedImports(list) &&
		list.elements.length > 0 &&
		list.elements.every((element) => element.isTypeOnly)
	);
}
function isShellPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Shell');
}
function safeChildrenCall(render: Record<string, unknown>) {
	const inner = render.expression as Record<string, unknown> | undefined;
	const call =
		inner?.type === 'ChainExpression' ? (inner.expression as Record<string, unknown>) : inner;
	const callee = call?.callee as Record<string, unknown> | undefined;
	return call?.type === 'CallExpression' &&
		call.optional === true &&
		callee?.type === 'Identifier' &&
		callee.name === 'children' &&
		Array.isArray(call.arguments) &&
		call.arguments.length === 0
		? call
		: undefined;
}
function declared(source: string, path: string, target: string) {
	const file = uiInstance(source);
	const allowed = approvedCatalogComponents(target);
	const imported = new Map<string, string>();
	const props = new Set<string>();
	for (const s of file?.statements ?? []) {
		if (typeOnly(s)) continue;
		if (ts.isImportDeclaration(s)) {
			const match = matchCatalogImport(s, path, allowed);
			if (!match || imported.has(match.name)) throw Error();
			imported.set(match.name, canonicalComponentPath(match.component));
			continue;
		}
		for (const key of propNames(s)) {
			if (props.has(key)) throw Error();
			props.add(key);
		}
	}
	return { props, imported };
}
function literal(attr: AST.Attribute | undefined) {
	const val = attr?.value;
	if (!Array.isArray(val) || val.length !== 1 || val[0].type !== 'Text') return '';
	return val[0].data;
}
function reference(attr: AST.Attribute) {
	if (Array.isArray(attr.value) && attr.value.length !== 1) return '';
	const val = Array.isArray(attr.value) ? attr.value[0] : attr.value;
	if (val === true || val.type !== 'ExpressionTag' || val.expression.type !== 'Identifier')
		return '';
	return val.expression.name;
}
export function walk(value: unknown, visit: (node: Record<string, unknown>) => void) {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walk(item, visit);
		return;
	}
	const node = value as Record<string, unknown>;
	visit(node);
	for (const [key, item] of Object.entries(node))
		if (!['loc', 'metadata', 'parent'].includes(key)) walk(item, visit);
}
function reads(node: AST.RegularElement, key: string) {
	let found = false;
	walk(node.fragment, (n) => {
		if (n.type === 'ExpressionTag' && (n.expression as { name?: string })?.name === key)
			found = true;
		if (n.type === 'EachBlock' && (n.expression as { name?: string })?.name === key) found = true;
	});
	return found;
}
const eventNames = new Set([
	'onclick',
	'onsubmit',
	'onchange',
	'oninput',
	'onkeydown',
	'onkeyup',
	'onpointerdown',
	'onpointerup',
	'ontoggle'
]);
function wiredEvent(action: string, events: AST.Attribute[], attrs: AST.Attribute[]) {
	return (
		action &&
		events.length === 1 &&
		eventNames.has(events[0].name) &&
		reference(events[0]) === action &&
		!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name))
	);
}
function mark(seen: Set<string>, key: string, issues: string[]) {
	if (seen.has(key)) issues.push('Duplicate binding ' + key);
	seen.add(key);
}
const named = (name:string) => z.object({type:z.literal('Identifier'),name:z.literal(name)});
const rowId = z.object({type:z.literal('MemberExpression'),computed:z.literal(false),object:named('row'),property:named('id')});
const taskLoop = z.object({expression:named('tasks'),context:named('row'),key:rowId});
const taskHref = z.object({
	type:z.literal('BinaryExpression'), operator:z.literal('+'),
	left:z.object({type:z.literal('Literal'),value:z.literal('/tasks/')}),
	right:z.object({type:z.literal('CallExpression'),callee:named('encodeURIComponent'),arguments:z.tuple([rowId])})
});
function plannedTaskLinks(fragment: AST.Fragment, safeCalls: Set<object>) {
	const links = new Set<object>();
	walk(fragment, node => {
		if (node.type !== 'EachBlock' || !taskLoop.safeParse(node).success) return;
		walk(node.body, child => {
			if (child.type !== 'RegularElement' || child.name !== 'a') return;
			const anchor = child as unknown as AST.RegularElement;
			const href = anchor.attributes.find((attr): attr is AST.Attribute => attr.type === 'Attribute' && attr.name === 'href');
			if (!href || Array.isArray(href.value) || href.value === true) return;
			const expr = href.value.expression;
			if (expr.type !== 'BinaryExpression' || !taskHref.safeParse(expr).success) return;
			safeCalls.add(expr.right);
			links.add(anchor);
		});
	});
	return links;
}
function controls(
	node: AST.RegularElement,
	seen: Set<string>,
	issues: string[],
	{ routes, taskLink }: {routes: Map<string, string[]>; taskLink: boolean}
) {
	const attrs = node.attributes.filter((a) => a.type === 'Attribute');
	const attr = (key: string) => attrs.find((a) => a.name === key);
	const events = attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
	const action = literal(attr('data-action'));
	const hrefAttr = attr('href');
	if (node.name === 'a' && hrefAttr && !action && events.length === 0) {
		const href = taskLink ? '/tasks/:id' : literal(hrefAttr);
		if (!taskLink && href === '/tasks/:id') issues.push('Task link requires the current row id');
		if (!isSafePlainRoute(href)) issues.push('Unsafe plain route on a: ' + (href || '(dynamic)'));
		else if (routes.get(href)?.length) mark(seen, routes.get(href)!.shift()!, issues);
		else issues.push('Unplanned plain route on a: ' + href);
	} else if (
		[action, events.length, control.has(node.name), roles.has(literal(attr('role')))].some(Boolean)
	) {
		if (!wiredEvent(action, events, attrs))
			issues.push('Unwired action or hand-written handler on ' + node.name);
		else mark(seen, 'action ' + action, issues);
	}
	const field = literal(attr('data-field'));
	if (!field && ['input', 'select', 'textarea', 'output'].includes(node.name))
		issues.push('Unwired input field on ' + node.name);
	if (field) {
		if (
			reads(node, field) ||
			attrs.some(
				(a) =>
					['value', 'checked', 'src', 'alt', 'title'].includes(a.name) && reference(a) === field
			)
		)
			mark(seen, 'field ' + field, issues);
		else issues.push('Unwired field ' + field);
	}
}
function forwardedProps(node: Record<string, unknown>, out: Set<string>) {
	const attrs = (node.attributes as AST.Attribute[] | undefined) ?? [];
	for (const attr of attrs) {
		if (attr.type !== 'Attribute') continue;
		const ref = reference(attr);
		if (ref) out.add(ref);
	}
}
function isForwardedCatalogProp(
	prop: string,
	forwarded: Set<string>,
	importedPaths: Set<string>,
	bindings: z.infer<typeof wiring>['bindings']
) {
	return (
		forwarded.has(prop) &&
		bindings.some(
			(b) =>
				b.kind !== 'route' &&
				b.prop === prop &&
				importedPaths.has(canonicalComponentPath(b.component))
		)
	);
}
function sourceBindings(
	source: string,
	expected: Set<string>,
	routes: Map<string, string[]>,
	context: { path: string; plan: z.infer<typeof wiring> }
) {
	const shell = isShellPath(context.path);
	const doc = parse(source, { modern: true });
	if (doc.module) throw Error();
	const { props, imported } = declared(source, context.path, context.plan.target);
	const seen = new Set<string>();
	const issues: string[] = [];
	const safeCalls = new Set<object>();
	const taskLinks = routes.has('/tasks/:id') && context.path.endsWith('/HubTasksPage.svelte') && expected.has('field tasks')
		? plannedTaskLinks(doc.fragment,safeCalls) : new Set<object>();
	const forwarded = new Set<string>();
	let slotRenders = 0;
	let pathnameUsed = false;
	walk(doc.fragment, (n) => {
		if (n.type === 'Component') {
			const name = String(n.name ?? '');
			if (!imported.has(name)) issues.push('Undeclared component ' + name);
			else forwardedProps(n, forwarded);
		}
		if (n.type === 'RenderTag') {
			const call = shell ? safeChildrenCall(n) : undefined;
			if (call) {
				safeCalls.add(call);
				slotRenders++;
			} else issues.push('Hand-written glue: RenderTag');
		}
		if (n.type === 'Identifier' && n.name === 'pathname') pathnameUsed = true;
		if (n.type === 'RegularElement')
			controls(n as unknown as AST.RegularElement, seen, issues, { routes, taskLink: taskLinks.has(n) });
		if (
			!(n.type === 'CallExpression' && safeCalls.has(n)) &&
			[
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
			].includes(String(n.type))
		)
			issues.push('Hand-written glue: ' + n.type);
	});
	const used = usedCatalogComponents(doc.fragment, walk);
	for (const name of imported.keys())
		if (!used.has(name)) issues.push('Unused catalog component import ' + name);
	for (const key of seen) if (!expected.has(key)) issues.push('Undeclared ' + key);
	for (const key of expected) {
		if (!seen.has(key)) issues.push('Missing ' + key);
		else if (key.startsWith('route ')) props.delete(key.split(' ')[1]);
		else if (!props.delete(key.split(' ')[1])) issues.push('Missing ' + key);
	}
	if (shell) {
		if (!props.delete('children')) issues.push('Missing slot children');
		if (!props.delete('pathname')) issues.push('Missing pathname');
		else if (!pathnameUsed) issues.push('Unwired pathname');
		if (slotRenders !== 1) issues.push('Slot render children?.() must appear exactly once');
	}
	const importedPaths = new Set(imported.values());
	for (const prop of props)
		if (!isForwardedCatalogProp(prop, forwarded, importedPaths, context.plan.bindings))
			issues.push('Unmapped prop ' + prop);
	return issues;
}
export function verifyUi(plan: z.infer<typeof wiring>, code: unknown, approved?: unknown) {
	const issues = [...plan.issues];
	const paths = new Set(plan.bindings.map((b) => b.component));
	const seen = new Set<string>();
	let files: z.infer<typeof wave>['files'];
	try {
		files = wave.parse(JSON.parse(z.string().parse(code))).files;
	} catch {
		return [...issues, 'Invalid UI file bundle. Expected JSON with Svelte files.'];
	}
	issues.push(
		...compositionSourceIssues(
			plan.target,
			files.map((f) => f.path)
		)
	);
	issues.push(
		...gallerySourceIssues(
			plan.target,
			files.map((f) => f.path)
		)
	);
	for (const { path, content } of files) {
		if (seen.has(path)) issues.push('Duplicate component ' + path);
		seen.add(path);
		paths.delete(path);
		const bindings = plan.bindings.filter((b) => b.component === path);
		const expected = new Set(bindings.map((b) => b.kind + ' ' + b.prop));
		const routes = new Map<string, string[]>();
		for (const b of bindings) {
			if (b.kind !== 'route') continue;
			const href = b.route ?? b.step;
			routes.set(href, [...(routes.get(href) ?? []), 'route ' + b.prop]);
		}
		try {
			if (plan.kind === 'page' || /Page$/.test(plan.target))
				issues.push(...checkPageBoundary(content, walk));
			const findings = approved
				? draftBindings(content, path, plan, { approved, walk, literal })
				: sourceBindings(content, expected, routes, { path, plan });
			for (const issue of findings) issues.push(path + ' — ' + issue);
		} catch {
			issues.push(
				path +
					(approved
						? ' — Invalid Svelte syntax or unsupported $props pattern. Use typed object destructuring.'
						: ' — hand-written glue or unsupported component source')
			);
		}
	}
	for (const path of paths) issues.push('Missing component ' + path);
	return [...new Set(issues)].slice(0, 100);
}
