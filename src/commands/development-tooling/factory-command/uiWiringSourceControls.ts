import type { AST } from 'svelte/compiler';
import { isSafePlainRoute } from './uiWiringDraft';
import { literal, reads, readsIdentifier, reference } from './uiWiringSourceAst';
import { readsNestedField } from './uiWiringSourceNested';
import { mark, wiredEvent } from './uiWiringSourceActions';
import { actionPayloadShape, readsFieldFromAttrsOrDirectives, recordPlannedAction } from './uiWiringSourceRepeated';
import { formatSafeComponentHrefRule, hasSafeBlankRel } from './uiWiringSafeComponentHref';
import type { ControlsContext } from './uiWiringSource.types';

const control = new Set(['button', 'a', 'input', 'textarea', 'select', 'form', 'summary']);
const roles = new Set(['button', 'link', 'tab', 'switch', 'checkbox', 'radio', 'menuitem', 'slider', 'option']);

function isSafeLinkifiedExternalAnchor(
	attrs: readonly AST.Attribute[],
	hrefAttr: AST.Attribute,
	ctx: ControlsContext
): boolean {
	if (!ctx.hasLinkSegments || literal(hrefAttr)) return false;
	if (literal(attrs.find((a) => a.name === 'target')) !== '_blank') return false;
	const relTokens = literal(attrs.find((a) => a.name === 'rel')).split(/\s+/).filter(Boolean);
	return relTokens.includes('noopener') && relTokens.includes('noreferrer');
}

function checkAnchorControl(
	node: AST.RegularElement,
	attrs: readonly AST.Attribute[],
	hrefAttr: AST.Attribute,
	seen: Set<string>,
	issues: string[],
	ctx: ControlsContext
): void {
	if (isSafeLinkifiedExternalAnchor(attrs, hrefAttr, ctx)) return;
	if (ctx.shell && ctx.shellNavHrefs?.length) {
		for (const h of ctx.shellNavHrefs) {
			if (!isSafePlainRoute(h, ctx.plannedRouteHrefs)) issues.push('Unsafe plain route on a: ' + h);
			else if (ctx.routes.get(h)?.length) mark(seen, ctx.routes.get(h)!.shift()!, issues);
			else if (!ctx.plannedRouteHrefs.has(h)) issues.push('Unplanned plain route on a: ' + h);
		}
		return;
	}
	const href = ctx.taskLink ? '/tasks/:id' : (ctx.dynamicRoute ?? literal(hrefAttr));
	const hrefPropRef = !href ? reference(hrefAttr) : '';
	if (hrefPropRef && ctx.safeGuardedHrefAnchors?.has(node)) {
		if (!hasSafeBlankRel(attrs)) {
			issues.push('External link target="_blank" requires rel="noopener noreferrer"');
		}
		if (ctx.expectedFields.has(hrefPropRef)) seen.add('field ' + hrefPropRef);
		return;
	}
	const isParentPassedSafeHref =
		Boolean(hrefPropRef) &&
		Boolean(ctx.parentPassedProps?.has(hrefPropRef)) &&
		Boolean(ctx.parentPassedHrefs?.size) &&
		[...(ctx.parentPassedHrefs ?? [])].every((h) => isSafePlainRoute(h, ctx.allPlanRouteHrefs));
	if (!ctx.taskLink && ctx.dynamicRoute !== '/tasks/:id' && href === '/tasks/:id') {
		issues.push('Task link requires the current row id');
	}
	if (isParentPassedSafeHref) return;
	if (!isSafePlainRoute(href, ctx.plannedRouteHrefs)) {
		const rawSlice =
			!href && ctx.source && typeof hrefAttr.start === 'number' && typeof hrefAttr.end === 'number'
				? ctx.source.slice(hrefAttr.start, hrefAttr.end).replace(/\s+/g, ' ').trim()
				: '';
		const found = href || rawSlice || '(dynamic)';
		const componentHrefHint =
			hrefPropRef && ctx.componentHrefProps?.has(hrefPropRef)
				? formatSafeComponentHrefRule(hrefPropRef)
				: ctx.dynamicRouteHint;
		issues.push('Unsafe plain route on a: ' + found + (componentHrefHint ? ' — ' + componentHrefHint : ''));
	} else if (ctx.routes.get(href)?.length) {
		mark(seen, ctx.routes.get(href)!.shift()!, issues);
	} else if (!ctx.plannedRouteHrefs.has(href)) {
		issues.push('Unplanned plain route on a: ' + href);
	}
}

function isLocalHandledControl(
	node: AST.RegularElement,
	attrs: AST.Attribute[],
	events: AST.Attribute[],
	action: string,
	ctx: ControlsContext
): boolean {
	const roleVal = literal(attrs.find((a) => a.name === 'role'));
	const allEventsSafe = events.length > 0 && events.every((e) => ctx.safeEvents.has(e));
	if (
		!action &&
		allEventsSafe &&
		(roles.has(roleVal) || attrs.some((a) => ['aria-pressed', 'aria-checked', 'aria-selected'].includes(a.name)))
	) {
		return true;
	}
	if (
		action &&
		ctx.interactiveLocalActions &&
		!ctx.expectedActions?.has(action) &&
		allEventsSafe &&
		!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name))
	) {
		return true;
	}
	if (
		!action &&
		allEventsSafe &&
		(roleVal === 'dialog' || node.name === 'section' || node.name === 'div') &&
		events.every((e) => e.name.toLowerCase() === 'onkeydown')
	) {
		return true;
	}
	return (
		!action &&
		events.length === 0 &&
		['input', 'textarea', 'select'].includes(node.name) &&
		node.attributes.some((a) => a.type === 'BindDirective' && ctx.safeBinds?.has(a))
	);
}

function checkActionControl(
	node: AST.RegularElement,
	attrs: AST.Attribute[],
	events: AST.Attribute[],
	action: string,
	seen: Set<string>,
	issues: string[],
	ctx: ControlsContext
): void {
	if (isLocalHandledControl(node, attrs, events, action, ctx)) return;
	const allEventsSafe = events.length > 0 && events.every((e) => ctx.safeEvents.has(e));
	const isMultiEvent =
		Boolean(action) &&
		Boolean(ctx.interactiveLocalActions) &&
		allEventsSafe &&
		events.some((e) => ctx.handlerActionBindings?.get(e) === action) &&
		!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name));
	const shape = actionPayloadShape(action, events, ctx.handlerActionBindings);
	if (isMultiEvent) recordPlannedAction(seen, ctx.actionShapes, action, shape, issues);
	else if (!wiredEvent(action, events, attrs, ctx.safeEvents)) {
		const rawText = (node.fragment?.nodes ?? []).filter((n): n is AST.Text => n.type === 'Text').map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim();
		const label = (rawText || literal(attrs.find((a) => a.name === 'aria-label')) || literal(attrs.find((a) => a.name === 'id'))).slice(0, 40);
		const evDesc = events.map((e) => (ctx.source && typeof e.start === 'number' && typeof e.end === 'number' ? ctx.source.slice(e.start, e.end).replace(/\s+/g, ' ').trim() : e.name).slice(0, 60)).join(', ');
		issues.push(`Unwired action or hand-written handler on ${node.name}${label ? ` "${label}"` : ''}${evDesc ? ` (${evDesc})` : ' (no handler)'}`);
	} else {
		recordPlannedAction(seen, ctx.actionShapes, action, shape, issues);
	}
}

function readsFieldFromElement(
	node: AST.RegularElement,
	attrs: AST.Attribute[],
	field: string,
	statePropOrigin?: ReadonlyMap<string, string>,
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
	if (reads(node, field)) return true;
	if ([...(statePropOrigin?.entries() ?? [])].some(([alias, origin]) => origin === field && reads(node, alias))) {
		return true;
	}
	if ([...(derivedPropOrigins?.entries() ?? [])].some(([alias, origins]) => origins.has(field) && reads(node, alias))) {
		return true;
	}
	if (attrs.some((a) => ['value', 'checked', 'src', 'alt', 'title'].includes(a.name) && reference(a) === field)) {
		return true;
	}
	if (readsFieldFromAttrsOrDirectives(node, attrs, field)) {
		return true;
	}
	return node.attributes.some((a) => {
		if (a.type !== 'BindDirective' || !['value', 'checked'].includes(a.name)) return false;
		const expr = a.expression as unknown as Record<string, unknown>;
		const ref = expr?.type === 'Identifier' ? String(expr.name ?? '') : '';
		return ref === field || statePropOrigin?.get(ref) === field || Boolean(derivedPropOrigins?.get(ref)?.has(field));
	});
}

function checkDataField(
	node: AST.RegularElement,
	attrs: AST.Attribute[],
	field: string,
	seen: Set<string>,
	issues: string[],
	ctx: ControlsContext
): void {
	const nestedParent = !ctx.expectedFields.has(field)
		? readsNestedField(node, field, ctx.expectedFields, ctx.eachAliases)
		: undefined;
	if (nestedParent) {
		seen.add('field ' + nestedParent);
		return;
	}
	if (
		(ctx.expectedFields.has(field) || !ctx.eachAliases?.has(field)) &&
		readsFieldFromElement(node, attrs, field, ctx.statePropOrigin, ctx.derivedPropOrigins)
	) {
		if (ctx.expectedFields.has(field)) seen.add('field ' + field);
		else mark(seen, 'field ' + field, issues);
		return;
	}
	const firstAlias = ctx.eachAliases ? [...ctx.eachAliases.keys()][0] : undefined;
	const firstExpected = [...ctx.expectedFields][0];
	const exprHint = ctx.expectedFields.has(field)
		? `{${field}}`
		: firstAlias
			? `{${firstAlias}.${field}}`
			: firstExpected
				? `{${firstExpected}.${field}}`
				: `{${field}}`;
	issues.push(`Unwired field ${field} (show ${exprHint} in this element or remove data-field)`);
}

export function controls(node: AST.RegularElement, seen: Set<string>, issues: string[], ctx: ControlsContext) {
	const attrs = node.attributes.filter((a) => a.type === 'Attribute');
	const attr = (key: string) => attrs.find((a) => a.name === key);
	const events = attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
	const action = literal(attr('data-action'));
	const hrefAttr = attr('href');
	if (node.name === 'a' && hrefAttr && !action && events.length === 0) {
		checkAnchorControl(node, attrs, hrefAttr, seen, issues, ctx);
	} else if ([action, events.length, control.has(node.name), roles.has(literal(attr('role')))].some(Boolean)) {
		checkActionControl(node, attrs, events, action, seen, issues, ctx);
	}
	const field = literal(attr('data-field'));
	const hasHiddenAttr = attrs.some((a) => a.name === 'hidden');
	if (field && hasHiddenAttr) {
		issues.push(
			`Hidden helper element <${node.name} hidden data-field="${field}"> is forbidden; bind "${field}" directly to a real attribute (class, data-*, href, aria-label) or visible element instead`
		);
		return;
	}
	const hasSafeBindValue = node.attributes.some((a) => a.type === 'BindDirective' && ctx.safeBinds?.has(a));
	if (!field && !hasSafeBindValue && ['input', 'select', 'textarea', 'output'].includes(node.name)) {
		issues.push('Unwired input field on ' + node.name);
	}
	if (field) checkDataField(node, attrs, field, seen, issues, ctx);
}
