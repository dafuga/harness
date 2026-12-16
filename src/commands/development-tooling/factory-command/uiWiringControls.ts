// @harness-uid u_kw7hf3onif
import { parse, type AST } from 'svelte/compiler';
import { declared, literal, reads, reference, walk } from './uiWiringAst';
import { isSafePlainRoute } from './uiWiringDraft';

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
function callTarget(render: Record<string, unknown>) {
	const inner = render.expression as Record<string, unknown> | undefined;
	return inner?.type === 'ChainExpression' ? (inner.expression as Record<string, unknown>) : inner;
}
function isChildrenCall(call: Record<string, unknown> | undefined) {
	const callee = call?.callee as Record<string, unknown> | undefined;
	return (
		call?.type === 'CallExpression' &&
		call.optional === true &&
		callee?.type === 'Identifier' &&
		callee.name === 'children' &&
		Array.isArray(call.arguments) &&
		call.arguments.length === 0
	);
}
function safeChildrenCall(render: Record<string, unknown>) {
	const call = callTarget(render);
	return isChildrenCall(call) ? call : undefined;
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
type ControlContext = {
	seen: Set<string>;
	issues: string[];
	routes: Map<string, string[]>;
	attrs: AST.Attribute[];
	action: string;
};
function takePlannedRoute(ctx: ControlContext, href: string) {
	const planned = ctx.routes.get(href);
	if (!planned?.length) return false;
	mark(ctx.seen, planned.shift()!, ctx.issues);
	return true;
}
function checkRouteControl(node: AST.RegularElement, ctx: ControlContext) {
	const hrefAttr = ctx.attrs.find((a) => a.name === 'href');
	const isAnchor =
		node.name === 'a' &&
		hrefAttr &&
		!ctx.action &&
		!ctx.attrs.some((a) => a.name.toLowerCase().startsWith('on'));
	if (!isAnchor) return false;
	const href = literal(hrefAttr);
	if (!isSafePlainRoute(href)) ctx.issues.push('Unsafe plain route on a: ' + (href || '(dynamic)'));
	else if (!takePlannedRoute(ctx, href)) ctx.issues.push('Unplanned plain route on a: ' + href);
	return true;
}
function checkActionControl(node: AST.RegularElement, ctx: ControlContext) {
	const events = ctx.attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
	const needsAction = [
		ctx.action,
		events.length,
		control.has(node.name),
		roles.has(literal(ctx.attrs.find((a) => a.name === 'role')))
	].some(Boolean);
	if (!needsAction) return;
	if (!wiredEvent(ctx.action, events, ctx.attrs))
		ctx.issues.push('Unwired action or hand-written handler on ' + node.name);
	else mark(ctx.seen, 'action ' + ctx.action, ctx.issues);
}
function checkFieldControl(node: AST.RegularElement, ctx: ControlContext) {
	const field = literal(ctx.attrs.find((a) => a.name === 'data-field'));
	if (!field && ['input', 'select', 'textarea', 'output'].includes(node.name))
		ctx.issues.push('Unwired input field on ' + node.name);
	if (!field) return;
	if (
		reads(node, field) ||
		ctx.attrs.some(
			(a) => ['value', 'checked', 'src', 'alt', 'title'].includes(a.name) && reference(a) === field
		)
	)
		mark(ctx.seen, 'field ' + field, ctx.issues);
	else ctx.issues.push('Unwired field ' + field);
}
function controls(
	node: AST.RegularElement,
	seen: Set<string>,
	issues: string[],
	routes: Map<string, string[]>
) {
	const ctx: ControlContext = {
		seen,
		issues,
		routes,
		attrs: node.attributes.filter((a) => a.type === 'Attribute'),
		action: ''
	};
	ctx.action = literal(ctx.attrs.find((a) => a.name === 'data-action'));
	if (!checkRouteControl(node, ctx)) checkActionControl(node, ctx);
	checkFieldControl(node, ctx);
}
const glueTypes = new Set([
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
type BindingsContext = {
	seen: Set<string>;
	issues: string[];
	safeCalls: Set<object>;
	slotRenders: number;
	pathnameUsed: boolean;
};
function checkRenderTag(n: Record<string, unknown>, ctx: BindingsContext, shell: boolean) {
	if (n.type !== 'RenderTag') return;
	const call = shell ? safeChildrenCall(n) : undefined;
	if (call) {
		ctx.safeCalls.add(call);
		ctx.slotRenders++;
	} else ctx.issues.push('Hand-written glue: RenderTag');
}
function checkGlueNode(n: Record<string, unknown>, ctx: BindingsContext) {
	if (n.type === 'CallExpression' && ctx.safeCalls.has(n)) return;
	if (glueTypes.has(String(n.type))) ctx.issues.push('Hand-written glue: ' + n.type);
}
function visitBindingNode(
	n: Record<string, unknown>,
	ctx: BindingsContext,
	routes: Map<string, string[]>,
	shell: boolean
) {
	checkRenderTag(n, ctx, shell);
	if (n.type === 'Identifier' && n.name === 'pathname') ctx.pathnameUsed = true;
	if (n.type === 'RegularElement')
		controls(n as unknown as AST.RegularElement, ctx.seen, ctx.issues, routes);
	checkGlueNode(n, ctx);
}
function reconcileBindings(ctx: BindingsContext, expected: Set<string>, props: Set<string>) {
	for (const key of ctx.seen) if (!expected.has(key)) ctx.issues.push('Undeclared ' + key);
	for (const key of expected) {
		if (!ctx.seen.has(key)) ctx.issues.push('Missing ' + key);
		else if (key.startsWith('route ')) props.delete(key.split(' ')[1]);
		else if (!props.delete(key.split(' ')[1])) ctx.issues.push('Missing ' + key);
	}
}
function checkShellBindings(ctx: BindingsContext, props: Set<string>) {
	if (!props.delete('children')) ctx.issues.push('Missing slot children');
	if (!props.delete('pathname')) ctx.issues.push('Missing pathname');
	else if (!ctx.pathnameUsed) ctx.issues.push('Unwired pathname');
	if (ctx.slotRenders !== 1) ctx.issues.push('Slot render children?.() must appear exactly once');
}
export function sourceBindings(
	source: string,
	expected: Set<string>,
	routes: Map<string, string[]>,
	shell: boolean
) {
	const doc = parse(source, { modern: true });
	if (doc.module) throw Error();
	const props = declared(source);
	const ctx: BindingsContext = {
		seen: new Set<string>(),
		issues: [],
		safeCalls: new Set<object>(),
		slotRenders: 0,
		pathnameUsed: false
	};
	walk(doc.fragment, (n) => visitBindingNode(n, ctx, routes, shell));
	reconcileBindings(ctx, expected, props);
	if (shell) checkShellBindings(ctx, props);
	for (const prop of props) ctx.issues.push('Unmapped prop ' + prop);
	return ctx.issues;
}
