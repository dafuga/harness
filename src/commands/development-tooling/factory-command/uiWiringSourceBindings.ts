import { parse, type AST } from 'svelte/compiler';
import { usedCatalogComponents } from './uiWiringComposition';
import { nonScalarFieldKinds } from './uiWiringPropShapes';
import { checkBoundFieldLiterals, collectSafeShellNodes, formatGlueIssue } from './uiWiringShellRules';
import { checkHollowUiSource } from './uiWiringHollowChecks';
import { dynamicRouteExamplesForComponent, plannedDynamicRouteLinks } from './uiWiringDynamicRoute';
import { checkExplorerSource } from './uiWiringExplorerChecks';
import { collectSafeInteractiveTemplateNodes } from './uiInteractiveScriptRules';
import { walk } from './uiWiringSourceAst';
import { collectEachAliases } from './uiWiringSourceNested';
import { checkTemplateScope, forwardedProps, isForwardedCatalogProp, safeChildrenCall } from './uiWiringSourceScope';
import { isForwardedChildActionProp, recordChildForwardedProps, unforwardedChildActionOwner } from './uiWiringChildActionForwarding';
import { declared, isShellPath, isWrapperPath, planNeedsLocalUiState } from './uiWiringSourceScript';
import { checkSrOnlyTechnicalText, collectUsedTechnicalProps } from './uiWiringSourceSrOnly';
import { collectSafeRowActions, plannedTaskLinks } from './uiWiringSourceActions';
import { controls } from './uiWiringSourceControls';
import { collectSafeGuardedHrefAnchors, recordAttributeBoundFields } from './uiWiringSafeComponentHref';
import { checkDesignStyling, checkStaticDataLiterals, checkTemplateDateFormatting } from './uiWiringSourceCss';
import { checkDeclaredFixtureProps, checkStateFixturePropTypes } from './uiWiringSourceFixtures';
import { checkComponentHrefAttr, checkFragmentBrokenText, collectShellNavLoops, DISALLOWED_GLUE_TYPES, isPageHeadingTitleEmpty } from './uiWiringSourceShellNav';
import type { DeclaredScriptInfo, SourceBindingsContext } from './uiWiringSource.types';

function checkNonScalarLengthReads(fragment: AST.Fragment, nonScalar: ReadonlyMap<string, string>, defaulted: ReadonlySet<string>, issues: string[]): void {
	walk(fragment, (n) => {
		const obj = n.object as Record<string, unknown> | undefined;
		const propNode = n.property as Record<string, unknown> | undefined;
		if (n.type === 'MemberExpression' && n.optional !== true && n.computed !== true && obj?.type === 'Identifier' && propNode?.type === 'Identifier' && propNode.name === 'length') {
			const prop = String(obj.name ?? '');
			if (nonScalar.get(prop) === 'array' && !defaulted.has(prop)) {
				issues.push(`Prop "${prop}" is read as ${prop}.length without a static default in $props() (would throw TypeError when mounted with no props; add ${prop} = [] in $props() or use (${prop} ?? []).length)`);
			}
		}
	});
}

function checkPageHeadingIssues(shell: boolean, context: SourceBindingsContext, used: ReadonlySet<string>, stats: { pageHeadingCount: number; pageHeadingEmptyTitle: boolean; rawH1Count: number }, issues: string[]): void {
	const planRequiresPageHeading =
		!shell &&
		context.path.includes('/pages/') &&
		(context.plan.components ?? []).some((c) => c.component.endsWith('/PageHeading.svelte'));
	if (planRequiresPageHeading && stats.pageHeadingCount !== 1) {
		issues.push(`Page plan includes PageHeading, so this page must import and render exactly one <PageHeading ... /> (found ${stats.pageHeadingCount}).`);
	}
	if (stats.pageHeadingEmptyTitle) {
		issues.push('<PageHeading> has an empty literal title=""; pass a non-empty title prop or fallback expression.');
	}
	if (used.has('PageHeading') && stats.rawH1Count > 0) {
		issues.push('Page composes <PageHeading> which already renders the page <h1>; remove the duplicate raw <h1> element from the page template (passing title={...} to <PageHeading> satisfies the title field binding).');
	}
}

function checkBindingCompleteness(
	expected: Set<string>,
	seen: Set<string>,
	dec: DeclaredScriptInfo,
	forwarded: Set<string>,
	forwardedByChild: Map<string, Map<string, Set<string>>>,
	forwardedSafeActions: Set<string>,
	usedRouteProps: Set<string>,
	shell: boolean,
	wrapper: boolean,
	pathnameUsed: boolean,
	slotRenders: number,
	context: SourceBindingsContext,
	issues: string[]
): void {
	for (const key of seen) {
		const [, prop] = key.split(' ');
		if (!expected.has(key) && !context.pinnedProps?.has(prop)) issues.push('Undeclared ' + key);
	}
	for (const rp of usedRouteProps) if (expected.has('field ' + rp)) seen.add('field ' + rp);
	for (const origin of dec.interactiveInfo.statePropOrigin.values()) {
		if (/^(?:initialStatus|projectId|taskId|itemId|partId)$/i.test(origin) && expected.has('field ' + origin)) seen.add('field ' + origin);
	}
	for (const origins of dec.interactiveInfo.derivedPropOrigins.values()) {
		for (const origin of origins) {
			if (/^(?:initialStatus|projectId|taskId|itemId|partId)$/i.test(origin) && expected.has('field ' + origin)) seen.add('field ' + origin);
		}
	}
	for (const [h, called] of dec.interactiveInfo.localHandlers) if (forwarded.has(h)) for (const c of called) forwardedSafeActions.add(c);
	for (const key of expected) {
		const [kind, prop] = key.split(' ');
		if (!seen.has(key) && kind === 'field' && dec.imported.size > 0 && forwarded.has(prop)) seen.add(key);
		if (!seen.has(key) && kind === 'action' && dec.imported.size > 0 && (forwarded.has(prop) || forwardedSafeActions.has(prop))) seen.add(key);
		if (!seen.has(key)) issues.push('Missing ' + key);
		else if (key.startsWith('route ')) dec.props.delete(prop);
		else if (!dec.props.delete(prop)) issues.push('Missing ' + key);
	}
	if (shell) {
		if (!dec.props.delete('children')) issues.push('Missing slot children');
		dec.props.delete('topbarActions');
		if (!dec.props.delete('pathname')) issues.push('Missing pathname');
		else if (!pathnameUsed) issues.push('Unwired pathname');
		if (slotRenders !== 1) issues.push('Slot render children?.() must appear exactly once');
	} else if (wrapper) {
		dec.props.delete('children');
		if (slotRenders > 1) issues.push('Slot render children?.() must appear at most once');
	}
	if (context.path.endsWith('/ChiefOfStaffWidget.svelte')) dec.props.delete('session');
	for (const cp of context.plan.contextProps ?? []) if (cp.component === context.path) dec.props.delete(cp.prop);
	const importedPaths = new Set(dec.imported.values());
	for (const prop of dec.props) {
		const mapped = context.pinnedProps?.has(prop) || context.parentPassedProps?.has(prop) || forwardedSafeActions.has(prop)
			|| isForwardedChildActionProp(prop, context.path, forwardedByChild, importedPaths, context.plan.bindings, context.descendantPaths)
			|| isForwardedCatalogProp(prop, forwarded, importedPaths, context.plan.bindings, context.catalogPinnedProps, context.descendantPaths);
		if (!mapped) {
			const owner = unforwardedChildActionOwner(prop, context.path, context.plan.bindings);
			issues.push(owner ? `Unmapped prop ${prop} (declared in $props() but not passed to <${owner}> — pass ${prop}={${prop}} or call ${prop}(...) inside the handler passed to <${owner} ${prop}={...} />)` : 'Unmapped prop ' + prop);
		}
	}
}

function walkSourceTemplate(
	fragment: AST.Fragment,
	dec: DeclaredScriptInfo,
	routes: Map<string, string[]>,
	plannedRouteHrefs: Set<string>,
	expectedFields: Set<string>,
	actionProps: Set<string>,
	nonScalar: ReadonlyMap<string, string>,
	safe: { calls: Set<object>; arrows: Set<object>; events: Set<object>; assignments: Set<object>; news: Set<object>; binds: Set<object>; htmlTags: Set<object> },
	handlerActionBindings: Map<object, string>,
	taskLinks: Set<object>,
	dynamicRoutes: Map<object, string>,
	shellNavAnchors: Map<object, readonly string[]>,
	shell: boolean,
	wrapper: boolean,
	allowLocal: boolean,
	context: SourceBindingsContext,
	source: string,
	seen: Set<string>,
	forwarded: Set<string>,
	forwardedByChild: Map<string, Map<string, Set<string>>>,
	issues: string[]
) {
	const elementEachAliases = collectEachAliases(fragment, expectedFields, safe.calls);
	const allPlanRouteHrefs = new Set(context.plan.bindings.filter((b) => b.kind === 'route').map((b) => b.route ?? b.step));
	const dynamicExamples = dynamicRouteExamplesForComponent(context.plan, context.path);
	const dynamicRouteHint = dynamicExamples.length
		? `row links must use exactly encodeURIComponent(<row>.<idField>) with no ?? or || fallback and no literal ":param". Accepted form(s): ${dynamicExamples.join(', ')}`
		: undefined;
	const stats = { slotRenders: 0, rawH1Count: 0, pageHeadingCount: 0, pageHeadingEmptyTitle: false, pathnameUsed: dec.shellPathnameUsed };
	const actionShapes = new Map<string, string>();
	const componentHrefProps =
		context.plan.kind === 'component'
			? new Set([...expectedFields].filter((f) => /^(?:href|url)$/i.test(f)))
			: new Set<string>();
	const { anchors: safeGuardedHrefAnchors, safeGuardCalls } = collectSafeGuardedHrefAnchors(fragment, componentHrefProps);
	for (const call of safeGuardCalls) safe.calls.add(call);
	walk(fragment, (n) => {
		if (n.type === 'Fragment' && Array.isArray(n.nodes)) checkFragmentBrokenText(n.nodes as Array<Record<string, unknown>>, nonScalar, actionProps, issues);
		if (n.type === 'Component') {
			const name = String(n.name ?? '');
			const attrs = (n.attributes as AST.Attribute[] | undefined) ?? [];
			if (name === 'PageHeading') { stats.pageHeadingCount++; if (isPageHeadingTitleEmpty(attrs)) stats.pageHeadingEmptyTitle = true; }
			if (!dec.imported.has(name)) issues.push('Undeclared component ' + name);
			else {
				const childPath = dec.imported.get(name)!;
				forwardedProps(n, forwarded);
				recordChildForwardedProps(n, childPath, dec.interactiveInfo.localHandlers, forwardedByChild);
				checkComponentHrefAttr(name, attrs, plannedRouteHrefs, routes, seen, issues, {
					childPath,
					planKind: context.plan.kind,
					expectedFields,
					eachAliases: elementEachAliases.get(n),
					lockedChildSources: context.lockedChildSources
				});
			}
		}
		if (n.type === 'RenderTag') {
			const hit = shell || wrapper ? safeChildrenCall(n, shell) : undefined;
			if (hit) { safe.calls.add(hit.call); if (hit.name === 'children') stats.slotRenders++; } else issues.push('Hand-written glue: RenderTag');
		}
		if (n.type === 'Identifier' && n.name === 'pathname') stats.pathnameUsed = true;
		if (n.type === 'RegularElement') {
			if (n.name === 'h1') stats.rawH1Count++;
			checkSrOnlyTechnicalText(n as unknown as AST.RegularElement, source, issues);
			recordAttributeBoundFields(
				n as unknown as AST.RegularElement,
				expectedFields,
				seen,
				context.plan.kind,
				dec.interactiveInfo.statePropOrigin,
				dec.interactiveInfo.derivedPropOrigins
			);
			controls(n as unknown as AST.RegularElement, seen, issues, {
				routes, plannedRouteHrefs, shell, taskLink: taskLinks.has(n), dynamicRoute: dynamicRoutes.get(n),
				safeEvents: safe.events, safeBinds: safe.binds, handlerActionBindings, expectedFields, expectedActions: actionProps,
				interactiveLocalActions: allowLocal, eachAliases: elementEachAliases.get(n), statePropOrigin: dec.interactiveInfo.statePropOrigin, derivedPropOrigins: dec.interactiveInfo.derivedPropOrigins,
				parentPassedProps: context.parentPassedProps, parentPassedHrefs: context.parentPassedHrefs, allPlanRouteHrefs, shellNavHrefs: shellNavAnchors.get(n), hasLinkSegments: dec.formatHelpers.has('linkSegments'), source, dynamicRouteHint, actionShapes,
				componentHrefProps, safeGuardedHrefAnchors
			});
		}
		const isSafe = (n.type === 'CallExpression' && safe.calls.has(n)) || (n.type === 'ArrowFunctionExpression' && safe.arrows.has(n)) || (n.type === 'AssignmentExpression' && safe.assignments.has(n)) || (n.type === 'NewExpression' && safe.news.has(n)) || (n.type === 'BindDirective' && safe.binds.has(n)) || (n.type === 'HtmlTag' && safe.htmlTags.has(n));
		if (!isSafe && DISALLOWED_GLUE_TYPES.has(String(n.type))) issues.push(formatGlueIssue(n));
	});
	return stats;
}

export function sourceBindings(source: string, expected: Set<string>, routes: Map<string, string[]>, context: SourceBindingsContext) {
	const shell = isShellPath(context.path);
	const wrapper = isWrapperPath(context.path);
	const doc = parse(source, { modern: true });
	if (doc.module) throw Error();
	const allowLocal = planNeedsLocalUiState(context.plan, context.path);
	const dec = declared(source, context.path, context.plan.target, Boolean(context.pinnedProps), shell, allowLocal, context.plan.bindings);
	const seen = new Set<string>();
	const issues: string[] = [...dec.scriptIssues];
	const scopeIds = new Set([...dec.props, ...dec.localStates, ...dec.interactiveInfo.derivedNames, ...dec.interactiveInfo.localHandlers.keys(), ...dec.interactiveInfo.bindRefs, ...dec.formatHelpers, ...dec.shellNavConsts.keys(), ...dec.shellHelpers, ...dec.shellDerivedNames]);
	checkTemplateScope(doc.fragment, scopeIds, issues);
	checkStaticDataLiterals(doc.fragment, issues);
	checkHollowUiSource({ path: context.path, fragment: doc.fragment, declaredProps: dec.props, bindings: context.plan.bindings, issues });
	checkStateFixturePropTypes(source, context.path, context.plan, issues);
	checkDeclaredFixtureProps(dec.props, context.path, context.plan, issues);
	const safe = { calls: new Set<object>(), arrows: new Set<object>(), events: new Set<object>(), assignments: new Set<object>(), news: new Set<object>(), binds: new Set<object>(), htmlTags: new Set<object>() };
	const handlerActionBindings = new Map<object, string>();
	checkTemplateDateFormatting(doc.fragment, dec.formatHelpers, safe.calls, issues);
	const plannedRouteHrefs = new Set(routes.keys());
	const expectedFields = new Set([...expected].filter((k) => k.startsWith('field ')).map((k) => k.slice('field '.length)));
	const nonScalar = nonScalarFieldKinds(context.plan, context.path);
	checkNonScalarLengthReads(doc.fragment, nonScalar, dec.defaulted, issues);
	const actionProps = new Set(context.plan.bindings.filter((b) => b.component === context.path && b.kind === 'action').map((b) => b.prop));
	const allDeclaredActionProps = new Set(context.plan.bindings.filter((b) => b.kind === 'action' && dec.props.has(b.prop)).map((b) => b.prop));
	const forwardedSafeActions = new Set<string>();
	checkDesignStyling(source, doc, context, issues);
	checkBoundFieldLiterals(doc.fragment, context.plan.bindings, context.path, issues, context.plan.states, dec.interactiveInfo.derivedPropOrigins, dec.interactiveInfo.statePropOrigin);
	collectSafeRowActions(doc.fragment, expected, { calls: safe.calls, arrows: safe.arrows, events: safe.events, forwardedActions: forwardedSafeActions }, expectedFields, allDeclaredActionProps);
	collectSafeShellNodes(doc.fragment, dec.localStates, expected, { calls: safe.calls, arrows: safe.arrows, events: safe.events, assignments: safe.assignments, news: safe.news });
	if (allowLocal) collectSafeInteractiveTemplateNodes(doc.fragment, dec.interactiveInfo, dec.props, { calls: safe.calls, arrows: safe.arrows, events: safe.events, assignments: safe.assignments, binds: safe.binds, handlerActionBindings });
	const taskLinks = routes.has('/tasks/:id') && context.path.endsWith('/HubTasksPage.svelte') && expected.has('field tasks') ? plannedTaskLinks(doc.fragment, safe.calls) : new Set<object>();
	const usedRouteProps = new Set<string>();
	const dynamicRoutes = context.path.endsWith('/HubTasksPage.svelte') ? new Map<object, string>() : plannedDynamicRouteLinks(doc.fragment, plannedRouteHrefs, dec.props, safe.calls, usedRouteProps);
	checkExplorerSource({ target: context.plan.target, fragment: doc.fragment, dynamicRoutes, issues });
	const shellNavAnchors = new Map<object, readonly string[]>();
	if (shell && dec.shellNavConsts.size > 0) collectShellNavLoops(doc.fragment, dec.shellNavConsts, safe.calls, safe.htmlTags, shellNavAnchors);
	const forwarded = new Set<string>();
	const forwardedByChild = new Map<string, Map<string, Set<string>>>();
	const stats = walkSourceTemplate(doc.fragment, dec, routes, plannedRouteHrefs, expectedFields, actionProps, nonScalar, safe, handlerActionBindings, taskLinks, dynamicRoutes, shellNavAnchors, shell, wrapper, allowLocal, context, source, seen, forwarded, forwardedByChild, issues);
	collectUsedTechnicalProps(doc.fragment, dec.interactiveInfo.statePropOrigin, dec.interactiveInfo.derivedPropOrigins, expected, seen);
	const used = usedCatalogComponents(doc.fragment, walk);
	checkPageHeadingIssues(shell, context, used, stats, issues);
	for (const name of dec.imported.keys()) if (!used.has(name)) issues.push('Unused catalog component import ' + name);
	checkBindingCompleteness(expected, seen, dec, forwarded, forwardedByChild, forwardedSafeActions, usedRouteProps, shell, wrapper, stats.pathnameUsed, stats.slotRenders, context, issues);
	return issues;
}
