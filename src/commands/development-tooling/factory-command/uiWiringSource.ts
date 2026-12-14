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
import { uiInstance, uiProps } from './factoryUiProps';
import { matchesFieldType } from './factoryRunUiFixtureMount';
import type { wiring } from './uiWiringPlan';
import { nonScalarFieldKinds } from './uiWiringPropShapes';
import { catalogFixturePropShapeIssues, catalogPassedPropIssues } from './uiWiringCatalogPropShapes';
import {
	checkBoundFieldLiterals,
	collectSafeShellNodes,
	formatGlueIssue,
	parseShellLocalToggleState
} from './uiWiringShellRules';
import { checkHollowUiSource } from './uiWiringHollowChecks';
import { plannedDynamicRouteLinks } from './uiWiringDynamicRoute';
import { checkExplorerSource } from './uiWiringExplorerChecks';
import { checkDlBaseStyleOverride, checkGlobalImportantChildOverride } from './uiBaseStylesheetRules';
import { checkComponentStaticCss, parseCssRules } from './uiComponentCssChecks';
import { checkHollowFormBundle } from './uiHollowFormChecks';
import {
	collectSafeInteractiveTemplateNodes,
	isInteractiveComponent,
	parseInteractiveScriptStatement,
	validateInteractiveStatements,
	type InteractiveScriptInfo
} from './uiInteractiveScriptRules';
import { companionFileIssues, companionOwnerSveltePath } from './uiComponentCompanions';
import {
	matchCompanionCssImport,
	matchShellAppStateImport,
	parseShellDerivedBy,
	parseShellNavItemsConst,
	parseShellRoutePathnameHelper
} from './uiWiringShellScript';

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
function isSafeStaticDefault(init: ts.Expression): boolean {
	if (
		ts.isStringLiteral(init) ||
		ts.isNoSubstitutionTemplateLiteral(init) ||
		ts.isNumericLiteral(init) ||
		init.kind === ts.SyntaxKind.TrueKeyword ||
		init.kind === ts.SyntaxKind.FalseKeyword ||
		init.kind === ts.SyntaxKind.NullKeyword
	)
		return true;
	if (ts.isIdentifier(init) && init.text === 'undefined') return true;
	if (ts.isArrayLiteralExpression(init) && init.elements.length === 0) return true;
	if (ts.isObjectLiteralExpression(init) && init.properties.length === 0) return true;
	return (
		ts.isArrowFunction(init) &&
		init.parameters.length === 0 &&
		ts.isBlock(init.body) &&
		init.body.statements.length === 0
	);
}
function scriptRuleError(file: ts.SourceFile, node: ts.Node, message: string): never {
	const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
	const snippet = node.getText(file).replace(/\s+/g, ' ').trim().slice(0, 80);
	throw new Error(`Line ${line}: ${message} (found "${snippet}")`);
}
function propNames(file: ts.SourceFile, s: ts.Statement, allowDefaults = false): Array<{ name: string; hasDefault: boolean }> {
	if (
		!ts.isVariableStatement(s) ||
		s.declarationList.declarations.length !== 1 ||
		s.modifiers?.length
	)
		scriptRuleError(
			file,
			s,
			'unsupported <script> statement; only type-only imports, approved catalog component imports, and one typed $props() destructuring are allowed in <script> (move helpers/formatting into inline template expressions)'
		);
	const d = s.declarationList.declarations[0];
	if (d.initializer?.getText(file) !== '$props()' || !ts.isObjectBindingPattern(d.name))
		scriptRuleError(
			file,
			s,
			'unsupported variable declaration in <script>; only one typed object destructuring let { ... }: Props = $props() is allowed (no const/let helpers or $derived in <script>)'
		);
	return d.name.elements.map((item) => {
		if (!ts.isIdentifier(item.name) || item.propertyName || item.dotDotDotToken)
			scriptRuleError(file, item, 'rest (...rest) or renamed alias (a: b) is not allowed in $props(); destructure each prop name directly');
		if (item.initializer && !allowDefaults && !isSafeStaticDefault(item.initializer))
			scriptRuleError(file, item, 'non-static default in $props(); use only static defaults (\'\', 0, false, null, [], {}, () => {})');
		return { name: item.name.text, hasDefault: Boolean(item.initializer) };
	});
}
function typeOnly(s: ts.Statement, allowProjectTypes = false) {
	if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) return true;
	if (!ts.isImportDeclaration(s)) return false;
	const specifier = s.moduleSpecifier.getText();
	const isRelative = specifier.startsWith("'./") || specifier.startsWith('"./');
	const isProjectType = allowProjectTypes && /^['"](?:\.\.?\/|\$(?:reports|lib|hub)\/)/.test(specifier);
	if (!isRelative && !isProjectType) return false;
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
function isWrapperPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Frame');
}
const ALLOWED_GLOBALS = new Set([
	'undefined', 'NaN', 'Infinity', 'encodeURIComponent', 'decodeURIComponent',
	'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'Date', 'Intl'
]);
function collectPatternNames(
	pattern: unknown,
	bound: Set<string>,
	props: ReadonlySet<string>,
	outerVars: ReadonlySet<string>,
	issues: string[]
) {
	if (!pattern || typeof pattern !== 'object') return;
	const node = pattern as Record<string, unknown>;
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		bound.add(node.name);
		return;
	}
	if (node.type === 'AssignmentPattern') {
		collectPatternNames(node.left, bound, props, outerVars, issues);
		checkExprIdentifiers(node.right, props, outerVars, issues);
		return;
	}
	if (node.type === 'RestElement') {
		collectPatternNames(node.argument, bound, props, outerVars, issues);
		return;
	}
	if (node.type === 'ArrayPattern' && Array.isArray(node.elements)) {
		for (const el of node.elements) collectPatternNames(el, bound, props, outerVars, issues);
		return;
	}
	if (node.type === 'ObjectPattern' && Array.isArray(node.properties)) {
		for (const prop of node.properties as Array<Record<string, unknown>>) {
			if (prop.type === 'RestElement') {
				collectPatternNames(prop.argument, bound, props, outerVars, issues);
			} else if (prop.type === 'Property') {
				if (prop.computed === true) checkExprIdentifiers(prop.key, props, outerVars, issues);
				collectPatternNames(prop.value, bound, props, outerVars, issues);
			}
		}
	}
}
function checkExprIdentifiers(
	expr: unknown,
	props: ReadonlySet<string>,
	eachVars: ReadonlySet<string>,
	issues: string[]
) {
	if (!expr || typeof expr !== 'object') return;
	if (Array.isArray(expr)) {
		for (const item of expr) checkExprIdentifiers(item, props, eachVars, issues);
		return;
	}
	const node = expr as Record<string, unknown>;
	if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
		const next = new Set(eachVars);
		const params = Array.isArray(node.params) ? node.params : [];
		for (const param of params) collectPatternNames(param, next, props, eachVars, issues);
		checkExprIdentifiers(node.body, props, next, issues);
		return;
	}
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		if (!props.has(node.name) && !eachVars.has(node.name) && !ALLOWED_GLOBALS.has(node.name))
			issues.push(`Undeclared identifier ${node.name} (not in $props() or enclosing #each; would throw ReferenceError at mount)`);
		return;
	}
	if (node.type === 'MemberExpression') {
		checkExprIdentifiers(node.object, props, eachVars, issues);
		if (node.computed === true) checkExprIdentifiers(node.property, props, eachVars, issues);
		return;
	}
	if (node.type === 'Property') {
		if (node.computed === true) checkExprIdentifiers(node.key, props, eachVars, issues);
		checkExprIdentifiers(node.value, props, eachVars, issues);
		return;
	}
	for (const [k, item] of Object.entries(node))
		if (!['loc', 'metadata', 'parent'].includes(k)) checkExprIdentifiers(item, props, eachVars, issues);
}
function checkTemplateScope(
	fragment: AST.Fragment,
	props: ReadonlySet<string>,
	issues: string[]
) {
	const visit = (value: unknown, eachVars: Set<string>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, eachVars);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'EachBlock') {
			checkExprIdentifiers(node.expression, props, eachVars, issues);
			const next = new Set(eachVars);
			if (node.context) collectPatternNames(node.context, next, props, eachVars, issues);
			if (typeof node.index === 'string' && node.index) next.add(node.index);
			checkExprIdentifiers(node.key, props, next, issues);
			visit(node.body, next);
			visit(node.fallback, eachVars);
			return;
		}
		if (node.type === 'IfBlock') {
			checkExprIdentifiers(node.test, props, eachVars, issues);
			visit(node.consequent, eachVars);
			visit(node.alternate, eachVars);
			return;
		}
		if (node.type === 'ExpressionTag' || node.type === 'RenderTag') {
			checkExprIdentifiers(node.expression, props, eachVars, issues);
			return;
		}
		for (const [k, item] of Object.entries(node))
			if (!['loc', 'metadata', 'parent'].includes(k)) visit(item, eachVars);
	};
	visit(fragment, new Set());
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
const FORMAT_TIME_SPEC_RE = /^['"](?:\$reports\/helpers\/strings\/formatTime|(?:\.\.\/)+helpers\/strings\/formatTime)(?:\.ts)?['"]$/;
const FORMAT_TIME_NAMES = new Set(['formatTime', 'timeLabel', 'displayTime']);

function matchFormatTimeImport(s: ts.ImportDeclaration): string[] | undefined {
	const spec = s.moduleSpecifier.getText();
	if (!FORMAT_TIME_SPEC_RE.test(spec)) return undefined;
	const named = s.importClause?.namedBindings;
	if (!named || !ts.isNamedImports(named) || !named.elements.length) return undefined;
	const out: string[] = [];
	for (const el of named.elements) {
		if (el.propertyName) return undefined;
		if (!FORMAT_TIME_NAMES.has(el.name.text)) return undefined;
		out.push(el.name.text);
	}
	return out;
}

function planNeedsLocalUiState(plan: z.infer<typeof wiring>, path: string): boolean {
	return isInteractiveComponent(plan, path);
}

function declared(
	source: string,
	path: string,
	target: string,
	allowDefaults = false,
	shell = false,
	allowPlannedLocalState = false
) {
	const file = uiInstance(source);
	const allowed = approvedCatalogComponents(target);
	const imported = new Map<string, string>();
	const formatHelpers = new Set<string>();
	const props = new Set<string>();
	const defaulted = new Set<string>();
	const localStates = new Set<string>();
	const shellNavConsts = new Map<string, { hrefs: string[]; hasSafeSvgIcons: boolean }>();
	const shellHelpers = new Set<string>();
	const shellDerivedNames = new Set<string>();
	let shellPathnameUsed = false;
	const interactiveInfo: InteractiveScriptInfo = {
		localStates,
		derivedNames: new Set<string>(),
		localHandlers: new Map<string, Set<string>>(),
		bindRefs: new Set<string>(),
		statePropOrigin: new Map<string, string>()
	};
	const interactiveStmts: ts.Statement[] = [];
	const onErr = (node: ts.Node, message: string): never => scriptRuleError(file!, node, message);
	for (const s of file?.statements ?? []) {
		if (typeOnly(s, allowDefaults)) continue;
		if (ts.isImportDeclaration(s)) {
			if (shell && matchShellAppStateImport(s)) continue;
			if (matchCompanionCssImport(s, path)) continue;
			const fmtNames = matchFormatTimeImport(s);
			if (fmtNames) {
				for (const fn of fmtNames) formatHelpers.add(fn);
				continue;
			}
			const match = matchCatalogImport(s, path, allowed);
			if (!match || imported.has(match.name)) {
				const allowedNames = allowed.map((c) => c.name).join(', ') || 'none';
				scriptRuleError(
					file!,
					s,
					`unapproved or duplicate import; only type-only imports and approved catalog components [${allowedNames}] are allowed`
				);
			}
			imported.set(match.name, canonicalComponentPath(match.component));
			continue;
		}
		if (shell) {
			const stateName = parseShellLocalToggleState(s, false);
			if (stateName) {
				if (localStates.has(stateName) || props.has(stateName))
					scriptRuleError(file!, s, `duplicate local state "${stateName}"`);
				localStates.add(stateName);
				continue;
			}
			const navConst = parseShellNavItemsConst(s);
			if (navConst) {
				shellNavConsts.set(navConst.name, { hrefs: navConst.hrefs, hasSafeSvgIcons: navConst.hasSafeSvgIcons });
				continue;
			}
			const helperName = parseShellRoutePathnameHelper(s);
			if (helperName) {
				shellHelpers.add(helperName);
				continue;
			}
			const derivedRes = parseShellDerivedBy(s, shellHelpers);
			if (derivedRes) {
				shellDerivedNames.add(derivedRes.name);
				if (derivedRes.readsPathname) shellPathnameUsed = true;
				continue;
			}
		} else if (allowPlannedLocalState) {
			if (parseInteractiveScriptStatement(file!, s, interactiveInfo, onErr)) {
				interactiveStmts.push(s);
				continue;
			}
		}
		for (const { name: key, hasDefault } of propNames(file!, s, allowDefaults)) {
			if (props.has(key) || localStates.has(key))
				scriptRuleError(file!, s, `duplicate prop "${key}" in $props()`);
			props.add(key);
			if (hasDefault) defaulted.add(key);
		}
	}
	if (allowPlannedLocalState && interactiveStmts.length > 0 && file) {
		const allowedCallees = new Set([
			...props,
			...interactiveInfo.localHandlers.keys(),
			...formatHelpers
		]);
		validateInteractiveStatements(file, interactiveStmts, allowedCallees, onErr);
	}
	return {
		props,
		imported,
		defaulted,
		localStates,
		formatHelpers,
		interactiveInfo,
		shellNavConsts,
		shellHelpers,
		shellDerivedNames,
		shellPathnameUsed
	};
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
function readsIdentifier(value: unknown, key: string): boolean {
	if (!value || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some((item) => readsIdentifier(item, key));
	const node = value as Record<string, unknown>;
	if (node.type === 'Identifier' && node.name === key) return true;
	if (node.type === 'MemberExpression') {
		return readsIdentifier(node.object, key) || (node.computed === true && readsIdentifier(node.property, key));
	}
	for (const [k, item] of Object.entries(node)) {
		if (['loc', 'metadata', 'parent'].includes(k)) continue;
		if (readsIdentifier(item, key)) return true;
	}
	return false;
}
function reads(node: AST.RegularElement, key: string) {
	let found = false;
	walk(node.fragment, (n) => {
		if (n.type === 'ExpressionTag' && readsIdentifier(n.expression, key)) found = true;
		if (n.type === 'EachBlock' && readsIdentifier(n.expression, key)) found = true;
		if (n.type === 'IfBlock' && readsIdentifier(n.test, key)) found = true;
	});
	return found;
}
type EachAliasBinding = { root: string; path: string[] };

function resolveBoundExprPath(
	value: unknown,
	expectedFields: ReadonlySet<string>,
	scope: ReadonlyMap<string, EachAliasBinding>
): EachAliasBinding | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const node = value as Record<string, unknown>;
	if (node.type === 'ChainExpression') {
		return resolveBoundExprPath(node.expression, expectedFields, scope);
	}
	if (node.type === 'LogicalExpression') {
		return (
			resolveBoundExprPath(node.left, expectedFields, scope) ??
			resolveBoundExprPath(node.right, expectedFields, scope)
		);
	}
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		const aliased = scope.get(node.name);
		if (aliased) return aliased;
		if (expectedFields.has(node.name)) return { root: node.name, path: [] };
		return undefined;
	}
	if (
		node.type === 'MemberExpression' &&
		node.computed === false &&
		(node.property as Record<string, unknown> | undefined)?.type === 'Identifier'
	) {
		const prop = String((node.property as Record<string, unknown>).name ?? '');
		const parent = resolveBoundExprPath(node.object, expectedFields, scope);
		if (parent) return { root: parent.root, path: [...parent.path, prop] };
	}
	return undefined;
}

function bindEachPattern(
	pattern: unknown,
	binding: EachAliasBinding,
	out: Map<string, EachAliasBinding>
) {
	if (!pattern || typeof pattern !== 'object') return;
	const node = pattern as Record<string, unknown>;
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		out.set(node.name, binding);
		return;
	}
	if (node.type === 'AssignmentPattern') {
		bindEachPattern(node.left, binding, out);
		return;
	}
	if (node.type === 'ObjectPattern' && Array.isArray(node.properties)) {
		for (const prop of node.properties) {
			if (!prop || typeof prop !== 'object') continue;
			const p = prop as Record<string, unknown>;
			if (p.type === 'RestElement') {
				bindEachPattern(p.argument, binding, out);
				continue;
			}
			const key = p.key as Record<string, unknown> | undefined;
			const keyName =
				key?.type === 'Identifier' && typeof key.name === 'string'
					? key.name
					: key?.type === 'Literal' && typeof key.value === 'string'
						? key.value
						: undefined;
			if (keyName) {
				bindEachPattern(p.value, { root: binding.root, path: [...binding.path, keyName] }, out);
			}
		}
		return;
	}
	if (node.type === 'ArrayPattern' && Array.isArray(node.elements)) {
		for (const el of node.elements) {
			if (!el || typeof el !== 'object') continue;
			const item = el as Record<string, unknown>;
			bindEachPattern(item.type === 'RestElement' ? item.argument : item, binding, out);
		}
	}
}

function collectEachAliases(
	fragment: AST.Fragment,
	expectedFields: ReadonlySet<string>
): WeakMap<object, Map<string, EachAliasBinding>> {
	const elementAliases = new WeakMap<object, Map<string, EachAliasBinding>>();
	const visit = (value: unknown, scope: Map<string, EachAliasBinding>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, scope);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'RegularElement' && scope.size > 0) {
			elementAliases.set(node, scope);
		}
		if (node.type === 'EachBlock') {
			visit(node.expression, scope);
			const next = new Map(scope);
			const resolved = resolveBoundExprPath(node.expression, expectedFields, scope);
			if (resolved) bindEachPattern(node.context, resolved, next);
			visit(node.body, next);
			visit(node.fallback, scope);
			return;
		}
		for (const [k, item] of Object.entries(node)) {
			if (!['loc', 'metadata', 'parent'].includes(k)) visit(item, scope);
		}
	};
	visit(fragment, new Map());
	return elementAliases;
}

function readsNestedExpr(
	value: unknown,
	field: string,
	expectedFields: ReadonlySet<string>,
	aliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	if (!value || typeof value !== 'object') return undefined;
	if (Array.isArray(value)) {
		for (const item of value) {
			const hit = readsNestedExpr(item, field, expectedFields, aliases);
			if (hit) return hit;
		}
		return undefined;
	}
	const node = value as Record<string, unknown>;
	if (
		node.type === 'MemberExpression' &&
		node.computed === false &&
		(node.property as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		(node.property as Record<string, unknown>).name === field
	) {
		for (const parent of expectedFields) {
			if (readsIdentifier(node.object, parent)) return parent;
		}
		if (aliases) {
			const resolved = resolveBoundExprPath(node.object, expectedFields, aliases);
			if (resolved && expectedFields.has(resolved.root)) return resolved.root;
		}
	}
	if (node.type === 'Identifier' && typeof node.name === 'string' && aliases) {
		const aliased = aliases.get(node.name);
		if (
			aliased &&
			expectedFields.has(aliased.root) &&
			aliased.path.length > 0 &&
			aliased.path[aliased.path.length - 1] === field
		) {
			return aliased.root;
		}
	}
	for (const [k, item] of Object.entries(node)) {
		if (['loc', 'metadata', 'parent'].includes(k)) continue;
		const hit = readsNestedExpr(item, field, expectedFields, aliases);
		if (hit) return hit;
	}
	return undefined;
}
function readsNestedField(
	node: AST.RegularElement,
	field: string,
	expectedFields: ReadonlySet<string>,
	aliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	let targetField = field;
	let targetParents = expectedFields;
	if (field.includes('.')) {
		const parts = field.split('.').filter(Boolean);
		if (parts.length >= 2 && expectedFields.has(parts[0])) {
			targetField = parts[parts.length - 1];
			targetParents = new Set([parts[0]]);
		}
	}
	let found: string | undefined;
	walk(node.fragment, (n) => {
		if (found) return;
		if (n.type === 'ExpressionTag') found = readsNestedExpr(n.expression, targetField, targetParents, aliases);
		else if (n.type === 'EachBlock') found = readsNestedExpr(n.expression, targetField, targetParents, aliases);
		else if (n.type === 'IfBlock') found = readsNestedExpr(n.test, targetField, targetParents, aliases);
	});
	if (!found) {
		for (const attr of node.attributes) {
			if (attr.type !== 'Attribute' || !['value', 'checked', 'src', 'alt', 'title'].includes(attr.name)) continue;
			found = readsNestedExpr(attr.value, targetField, targetParents, aliases);
			if (found) break;
		}
	}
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
function safeRowActionCall(
	attr: AST.Attribute,
	action: string,
	eachVars: ReadonlySet<string>
): { arrow: object; call: object } | undefined {
	if (attr.name !== 'onclick' || Array.isArray(attr.value) || attr.value === true) return undefined;
	const arrow = attr.value.expression as unknown as Record<string, unknown>;
	if (arrow?.type !== 'ArrowFunctionExpression' || arrow.async === true) return undefined;
	if (!Array.isArray(arrow.params) || arrow.params.length !== 0) return undefined;
	const call = arrow.body as Record<string, unknown> | undefined;
	if (call?.type !== 'CallExpression' || call.optional === true) return undefined;
	const callee = call.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'Identifier' || callee.name !== action) return undefined;
	const args = call.arguments as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(args) || args.length !== 1) return undefined;
	const arg = args[0];
	const isRow = arg?.type === 'Identifier' && eachVars.has(String(arg.name ?? ''));
	const isRowId =
		arg?.type === 'MemberExpression' &&
		arg.computed === false &&
		arg.optional !== true &&
		(arg.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		eachVars.has(String((arg.object as Record<string, unknown>).name ?? '')) &&
		(arg.property as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		/^(?:id|[a-z]+Id)$/i.test(String((arg.property as Record<string, unknown>).name ?? ''));
	return isRow || isRowId ? { arrow, call } : undefined;
}
function safeChildActionArrow(
	attr: AST.Attribute,
	allowedActions: ReadonlySet<string>,
	eachVars: ReadonlySet<string>
): { arrow: object; call: object; action: string } | undefined {
	if (Array.isArray(attr.value) || attr.value === true) return undefined;
	const arrow = attr.value.expression as unknown as Record<string, unknown>;
	if (arrow?.type !== 'ArrowFunctionExpression' || arrow.async === true) return undefined;
	const params = arrow.params as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(params)) return undefined;
	const paramNames = new Set<string>();
	for (const p of params) {
		if (p?.type !== 'Identifier' || typeof p.name !== 'string') return undefined;
		paramNames.add(p.name);
	}
	const call = arrow.body as Record<string, unknown> | undefined;
	if (call?.type !== 'CallExpression' || call.optional === true) return undefined;
	const callee = call.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'Identifier' || typeof callee.name !== 'string' || !allowedActions.has(callee.name)) {
		return undefined;
	}
	const args = call.arguments as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(args)) return undefined;
	const validArg = (arg: Record<string, unknown> | undefined): boolean => {
		if (!arg) return false;
		if (arg.type === 'Identifier' && typeof arg.name === 'string') {
			return paramNames.has(arg.name) || eachVars.has(arg.name);
		}
		if (arg.type === 'MemberExpression' && arg.computed === false && arg.optional !== true) {
			const obj = arg.object as Record<string, unknown> | undefined;
			const prop = arg.property as Record<string, unknown> | undefined;
			return (
				obj?.type === 'Identifier' &&
				typeof obj.name === 'string' &&
				(paramNames.has(obj.name) || eachVars.has(obj.name)) &&
				prop?.type === 'Identifier'
			);
		}
		return false;
	};
	if (!args.every(validArg)) return undefined;
	return { arrow, call, action: callee.name };
}
function collectSafeRowActions(
	fragment: AST.Fragment,
	expected: Set<string>,
	safe: { calls: Set<object>; arrows: Set<object>; events: Set<object>; forwardedActions?: Set<string> },
	seedVars: ReadonlySet<string> = new Set(),
	allowedChildActions: ReadonlySet<string> = new Set()
) {
	const visit = (value: unknown, eachVars: Set<string>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, eachVars);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'EachBlock') {
			const ctx = node.context as Record<string, unknown> | undefined;
			const next = ctx?.type === 'Identifier' && typeof ctx.name === 'string'
				? new Set([...eachVars, ctx.name]) : eachVars;
			visit(node.expression, eachVars);
			visit(node.body, next);
			visit(node.fallback, eachVars);
			return;
		}
		if (node.type === 'Component' && allowedChildActions.size > 0) {
			const attrs = (Array.isArray(node.attributes) ? node.attributes : []).filter(
				(a): a is AST.Attribute => Boolean(a && typeof a === 'object' && (a as { type?: string }).type === 'Attribute')
			);
			for (const attr of attrs) {
				const match = safeChildActionArrow(attr, allowedChildActions, eachVars);
				if (match) {
					safe.arrows.add(match.arrow);
					safe.calls.add(match.call);
					safe.forwardedActions?.add(match.action);
				}
			}
		}
		if (node.type === 'RegularElement' && eachVars.size > 0) {
			const el = node as unknown as AST.RegularElement;
			const attrs = el.attributes.filter((a) => a.type === 'Attribute');
			const action = literal(attrs.find((a) => a.name === 'data-action'));
			const events = attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
			if (
				action &&
				expected.has('action ' + action) &&
				events.length === 1 &&
				!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name))
			) {
				const match = safeRowActionCall(events[0], action, eachVars);
				if (match) {
					safe.arrows.add(match.arrow);
					safe.calls.add(match.call);
					safe.events.add(events[0]);
				}
			}
		}
		for (const [k, item] of Object.entries(node))
			if (!['loc', 'metadata', 'parent'].includes(k)) visit(item, eachVars);
	};
	visit(fragment, new Set(seedVars));
}
function wiredEvent(
	action: string,
	events: AST.Attribute[],
	attrs: AST.Attribute[],
	safeEvents: Set<object>
) {
	return (
		action &&
		events.length === 1 &&
		eventNames.has(events[0].name) &&
		(reference(events[0]) === action || safeEvents.has(events[0])) &&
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
	{
		routes,
		plannedRouteHrefs,
		shell,
		taskLink,
		dynamicRoute,
		safeEvents,
		safeBinds,
		handlerActionBindings,
		expectedFields,
		expectedActions,
		interactiveLocalActions,
		eachAliases,
		statePropOrigin,
		parentPassedProps,
		parentPassedHrefs,
		allPlanRouteHrefs,
		shellNavHrefs
	}: {
		routes: Map<string, string[]>;
		plannedRouteHrefs: ReadonlySet<string>;
		shell: boolean;
		taskLink: boolean;
		dynamicRoute?: string;
		safeEvents: Set<object>;
		safeBinds?: ReadonlySet<object>;
		handlerActionBindings?: ReadonlyMap<object, string>;
		expectedFields: ReadonlySet<string>;
		expectedActions?: ReadonlySet<string>;
		interactiveLocalActions?: boolean;
		eachAliases?: ReadonlyMap<string, EachAliasBinding>;
		statePropOrigin?: ReadonlyMap<string, string>;
		parentPassedProps?: ReadonlySet<string>;
		parentPassedHrefs?: ReadonlySet<string>;
		allPlanRouteHrefs?: ReadonlySet<string>;
		shellNavHrefs?: readonly string[];
	}
) {
	const attrs = node.attributes.filter((a) => a.type === 'Attribute');
	const attr = (key: string) => attrs.find((a) => a.name === key);
	const events = attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
	const action = literal(attr('data-action'));
	const hrefAttr = attr('href');
	if (node.name === 'a' && hrefAttr && !action && events.length === 0) {
		if (shell && shellNavHrefs?.length) {
			for (const h of shellNavHrefs) {
				if (!isSafePlainRoute(h, plannedRouteHrefs))
					issues.push('Unsafe plain route on a: ' + h);
				else if (routes.get(h)?.length) mark(seen, routes.get(h)!.shift()!, issues);
				else if (!plannedRouteHrefs.has(h))
					issues.push('Unplanned plain route on a: ' + h);
			}
			return;
		}
		const href = taskLink ? '/tasks/:id' : (dynamicRoute ?? literal(hrefAttr));
		const hrefPropRef = !href ? reference(hrefAttr) : '';
		const isParentPassedSafeHref =
			Boolean(hrefPropRef) &&
			Boolean(parentPassedProps?.has(hrefPropRef)) &&
			Boolean(parentPassedHrefs?.size) &&
			[...(parentPassedHrefs ?? [])].every((h) => isSafePlainRoute(h, allPlanRouteHrefs));
		if (!taskLink && dynamicRoute !== '/tasks/:id' && href === '/tasks/:id')
			issues.push('Task link requires the current row id');
		if (isParentPassedSafeHref) {
			// Child component receives literal planned route(s) via parent-passed href prop (e.g. StatusCard).
		} else if (!isSafePlainRoute(href, plannedRouteHrefs))
			issues.push('Unsafe plain route on a: ' + (href || '(dynamic)'));
		else if (routes.get(href)?.length) mark(seen, routes.get(href)!.shift()!, issues);
		else if (plannedRouteHrefs.has(href)) {
			// Repeat links to an already planned route (e.g. shell nav or post-submit /needs-you link) are allowed.
		} else issues.push('Unplanned plain route on a: ' + href);
	} else if (
		[action, events.length, control.has(node.name), roles.has(literal(attr('role')))].some(Boolean)
	) {
		const allEventsSafe = events.length > 0 && events.every((e) => safeEvents.has(e));
		const isLocalInteractiveSelection =
			!action &&
			allEventsSafe &&
			(roles.has(literal(attr('role'))) ||
				attrs.some((a) => a.name === 'aria-pressed' || a.name === 'aria-checked' || a.name === 'aria-selected'));
		const isLocalInteractiveStepAction =
			Boolean(action) &&
			Boolean(interactiveLocalActions) &&
			!expectedActions?.has(action) &&
			allEventsSafe &&
			!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name));
		const isDialogKeydown =
			!action &&
			allEventsSafe &&
			literal(attr('role')) === 'dialog' &&
			events.every((e) => e.name.toLowerCase() === 'onkeydown');
		const isMultiEventInteractiveAction =
			Boolean(action) &&
			Boolean(interactiveLocalActions) &&
			allEventsSafe &&
			events.some((e) => handlerActionBindings?.get(e) === action) &&
			!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name));
		const isLocalBoundInput =
			!action &&
			events.length === 0 &&
			['input', 'textarea', 'select'].includes(node.name) &&
			node.attributes.some((a) => a.type === 'BindDirective' && safeBinds?.has(a));
		if (isLocalInteractiveSelection || isLocalBoundInput || isLocalInteractiveStepAction || isDialogKeydown) {
			// Local interactive control, bind:value input, dialog keydown, or local step action handled by local $state.
		} else if (isMultiEventInteractiveAction) {
			mark(seen, 'action ' + action, issues);
		} else if (!wiredEvent(action, events, attrs, safeEvents))
			issues.push('Unwired action or hand-written handler on ' + node.name);
		else mark(seen, 'action ' + action, issues);
	}
	const field = literal(attr('data-field'));
	const hasSafeBindValue = node.attributes.some((a) => a.type === 'BindDirective' && safeBinds?.has(a));
	if (!field && !hasSafeBindValue && ['input', 'select', 'textarea', 'output'].includes(node.name))
		issues.push('Unwired input field on ' + node.name);
	if (field) {
		const nestedParent = !expectedFields.has(field)
			? readsNestedField(node, field, expectedFields, eachAliases)
			: undefined;
		if (nestedParent) {
			seen.add('field ' + nestedParent);
		} else if (
			(expectedFields.has(field) || !eachAliases?.has(field)) &&
			(reads(node, field) ||
				[...(statePropOrigin?.entries() ?? [])].some(([alias, origin]) => origin === field && reads(node, alias)) ||
				attrs.some(
					(a) =>
						['value', 'checked', 'src', 'alt', 'title'].includes(a.name) && reference(a) === field
				) ||
				node.attributes.some((a) => {
					if (a.type !== 'BindDirective' || !['value', 'checked'].includes(a.name)) return false;
					const expr = a.expression as unknown as Record<string, unknown>;
					const ref = expr?.type === 'Identifier' ? String(expr.name ?? '') : '';
					return ref === field || statePropOrigin?.get(ref) === field;
				}))
		) {
			mark(seen, 'field ' + field, issues);
		} else {
			const firstAlias = eachAliases ? [...eachAliases.keys()][0] : undefined;
			const firstExpected = [...expectedFields][0];
			const exprHint = expectedFields.has(field)
				? `{${field}}`
				: firstAlias
					? `{${firstAlias}.${field}}`
					: firstExpected
						? `{${firstExpected}.${field}}`
						: `{${field}}`;
			issues.push(
				`Unwired field ${field} (show ${exprHint} in this element or remove data-field)`
			);
		}
	}
}
function collectExprIdentifiers(node: unknown, out: Set<string>) {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const item of node) collectExprIdentifiers(item, out);
		return;
	}
	const rec = node as Record<string, unknown>;
	if (rec.type === 'Identifier' && typeof rec.name === 'string') {
		out.add(rec.name);
		return;
	}
	if (rec.type === 'MemberExpression') {
		collectExprIdentifiers(rec.object, out);
		if (rec.computed) collectExprIdentifiers(rec.property, out);
		return;
	}
	if (rec.type === 'Property') {
		if (rec.computed) collectExprIdentifiers(rec.key, out);
		collectExprIdentifiers(rec.value, out);
		return;
	}
	for (const [k, v] of Object.entries(rec)) {
		if (k !== 'loc' && k !== 'metadata' && k !== 'parent') collectExprIdentifiers(v, out);
	}
}
function forwardedProps(node: Record<string, unknown>, out: Set<string>) {
	const attrs = (node.attributes as AST.Attribute[] | undefined) ?? [];
	for (const attr of attrs) {
		if (attr.type !== 'Attribute') continue;
		const ref = reference(attr);
		if (ref) {
			out.add(ref);
			continue;
		}
		if (attr.value && typeof attr.value === 'object') collectExprIdentifiers(attr.value, out);
	}
}
function isForwardedCatalogProp(
	prop: string,
	forwarded: Set<string>,
	importedPaths: Set<string>,
	bindings: z.infer<typeof wiring>['bindings'],
	catalogPinnedProps?: ReadonlyMap<string, ReadonlySet<string>>
) {
	if (!forwarded.has(prop)) return false;
	if (
		bindings.some(
			(b) =>
				b.kind !== 'route' &&
				b.prop === prop &&
				importedPaths.has(canonicalComponentPath(b.component))
		)
	)
		return true;
	if (!catalogPinnedProps) return false;
	for (const imported of importedPaths) {
		if (catalogPinnedProps.get(imported)?.has(prop)) return true;
	}
	return false;
}
const BROKEN_TEXT_RE = /\[object\s+[A-Z]\w*\]|\(\s*[^)]*\s*\)\s*=>|\bfunction\s*[A-Za-z_$]*\s*\(/;
const HARDCODED_DATE_RE =
	/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
const HARDCODED_COUNT_RE =
	/\b(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten)\s+(?:tasks?|agents?|projects?|plans?|reminders?|runs?|requests?|apps?)\b/i;

function checkStaticDataLiterals(fragment: AST.Fragment, issues: string[]) {
	walk(fragment, (n) => {
		if (n.type !== 'Text' || typeof n.data !== 'string') return;
		const dateMatch = HARDCODED_DATE_RE.exec(n.data);
		if (dateMatch) {
			issues.push(
				`Hardcoded date literal "${dateMatch[0]}" in static template text; bind dates from props or omit`
			);
		}
		const countMatch = HARDCODED_COUNT_RE.exec(n.data);
		if (countMatch) {
			issues.push(
				`Hardcoded count literal "${countMatch[0]}" in static template text; bind counts from props or omit`
			);
		}
	});
}
function designClasses(plan: z.infer<typeof wiring>): string[] {
	const html = plan.design?.[0]?.html ?? '';
	if (!html) return [];
	const out = new Set<string>();
	const re = /\bclass="([^"]+)"/g;
	for (let m = re.exec(html); m; m = re.exec(html)) {
		for (const cls of m[1].split(/\s+/)) if (cls && !/^(?:content|design-page)$/.test(cls)) out.add(cls);
	}
	return [...out];
}
function checkDesignStyling(
	source: string,
	doc: ReturnType<typeof parse>,
	context: { path: string; plan: z.infer<typeof wiring>; companionCss?: string },
	issues: string[]
) {
	if (!context.plan.design?.length) return;
	const base = (context.path.split('/').pop() ?? context.path).replace(/\.svelte$/, '');
	const isPrimary = base === context.plan.target || context.path.includes('/pages/') || isShellPath(context.path);
	if (!isPrimary) return;
	const combinedCss = [doc.css?.content.styles ?? '', context.companionCss ?? '']
		.filter((s) => s.trim().length > 0)
		.join('\n');
	if (!combinedCss.trim()) {
		issues.push('Unstyled component: missing <style> block from approved design; copy the approved design CSS into <style> with responsive @media queries');
	} else {
		const isShell = isShellPath(context.path);
		const isSharedComponent = !isShell && !context.path.includes('/pages/');
		checkComponentStaticCss(
			combinedCss,
			doc,
			{ isComponentKind: context.plan.kind === 'component', isSharedComponent, isShell },
			issues
		);
		const isPageComponent = !isShell && context.path.includes('/pages/');
		if (isPageComponent) {
			checkPageRootStaticCss(combinedCss, source, issues);
		}
	}
	const classes = designClasses(context.plan);
	if (classes.length && !classes.some((cls) => new RegExp(`\\b${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(source))) {
		issues.push(`Unstyled component: template uses none of the approved design classes (${classes.slice(0, 6).join(', ')}); reproduce the approved design HTML structure and classes`);
	}
}

function parseCssPx(raw: string): number | null {
	const token = raw.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
	if (!token || token === '0') return 0;
	const px = /^(-?[\d.]+)px$/.exec(token);
	if (px) return Number(px[1]);
	const rem = /^(-?[\d.]+)(?:rem|em)$/.exec(token);
	if (rem) return Number(rem[1]) * 16;
	return null;
}

const PAGE_ROOT_SELECTOR_RE =
	/^(?:main(?:\.[\w-]+|\[data-part=[^\]]+\])?|\.ny|\.page|\.ny-wrap|\.page-wrap)$/i;

const LIST_SCROLLBOX_SELECTOR_RE = /(?:grid|list|cards|rows|items|\bul\b|\bol\b|\bsection\b)/i;

/** Static code-part CSS check for page root flush spacing, <PageHeading> spacing, and list scroll-boxes. */
export function checkPageRootStaticCss(css: string, source: string, issues: string[]): void {
	const rules = parseCssRules(css);
	let hasRootPaddingErr = false;
	let hasRootMarginErr = false;
	let hasCenterErr = false;
	let hasHeadingGap = false;
	for (const rule of rules) {
		const selectors = rule.selector
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		const isRootRule = selectors.some((s) => PAGE_ROOT_SELECTOR_RE.test(s));
		const decls = rule.declarations;
		if (isRootRule) {
			if (!hasRootPaddingErr) {
				for (const d of decls) {
					if (d.prop !== 'padding' && d.prop !== 'padding-top') continue;
					const top = parseCssPx(d.value);
					if (top !== null && top > 4) {
						hasRootPaddingErr = true;
						issues.push(
							`Page root CSS adds outer top padding (${Math.round(top)}px > 4px in "${selectors[0]}"); set padding: 0; margin: 0; on the page root and all @media blocks so the shell owns outer spacing`
						);
						break;
					}
				}
			}
			if (!hasRootMarginErr) {
				for (const d of decls) {
					if (d.prop !== 'margin' && d.prop !== 'margin-top') continue;
					const first = d.value.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
					const top = parseCssPx(first);
					if (first === 'auto' || (top !== null && top > 4)) {
						hasRootMarginErr = true;
						issues.push(
							`Page root CSS adds outer top margin (${first} in "${selectors[0]}"); set margin: 0; on the page root so the shell owns outer spacing`
						);
						break;
					}
				}
			}
			if (
				!hasCenterErr &&
				decls.some((d) => (d.prop === 'justify-content' || d.prop === 'align-content') && /^center$/i.test(d.value))
			) {
				hasCenterErr = true;
				issues.push(
					`Page root CSS vertically centers content ("${selectors[0]}"); use justify-content: flex-start so the title starts at the top`
				);
			}
		}
		if (!hasHeadingGap) {
			for (const d of decls) {
				if (d.prop === 'gap' || d.prop === 'row-gap') {
					const g = parseCssPx(d.value);
					if (g !== null && g >= 16) { hasHeadingGap = true; break; }
				}
				if (d.prop === 'margin' || d.prop === 'margin-top' || d.prop === 'margin-bottom') {
					const tokens = d.value.trim().split(/\s+/);
					const top = parseCssPx(tokens[0] ?? '');
					const bottom = tokens.length >= 3 ? parseCssPx(tokens[2] ?? '') : top;
					if ((top !== null && top >= 16) || (bottom !== null && bottom >= 16)) { hasHeadingGap = true; break; }
				}
			}
		}
		if (!rule.inAtRule && selectors.some((s) => LIST_SCROLLBOX_SELECTOR_RE.test(s))) {
			const hasMaxH = decls.some((d) => d.prop === 'max-height' && !/^none$/i.test(d.value));
			const hasScroll = decls.some(
				(d) => (d.prop === 'overflow' || d.prop === 'overflow-y') && /\b(?:auto|scroll)\b/i.test(d.value)
			);
			if (hasMaxH && hasScroll) {
				issues.push(
					`Page list/grid "${selectors[0]}" sets max-height with overflow-y: auto/scroll (inner scroll box inside page); remove max-height and overflow-y so the page scrolls naturally`
				);
			}
		}
	}
	if (source.includes('<PageHeading') && !hasHeadingGap) {
		issues.push(
			'Page composes <PageHeading> (which has margin: 0) with no >=16px vertical spacing below it; set display: flex; flex-direction: column; gap: 24px; on the page root (or margin-top: 24px on the first content block)'
		);
	}
}
const ISO_PROP_NAME_RE = /^(?:created|updated|due|armed|synced|nextRun|lastRun)At$/;

function valueTypeName(value: unknown): string {
	if (value === null) return 'null';
	if (Array.isArray(value)) return 'array';
	return typeof value;
}

export function checkStateFixturePropTypes(
	source: string,
	path: string,
	plan: z.infer<typeof wiring>,
	issues: string[]
) {
	if (!path.includes('/pages/')) return;
	const usesImportedPropsType = /import\s+type\s+\{[^}]*Props\b[^}]*\}\s+from\s+['"]\.\/[\w.-]+\.types(?:\.ts)?['"]/.test(
		source
	);
	let fields: ReturnType<typeof uiProps> | undefined;
	try {
		fields = uiProps(source, false, undefined, path);
	} catch (err) {
		fields = undefined;
		if (!usesImportedPropsType) {
			const detail = err instanceof Error && err.message.trim() ? err.message.trim() : 'Unsupported or ambiguous Svelte prop contract';
			issues.push(detail);
		}
	}
	if (fields) {
		const compName = (path.split('/').pop() ?? path).replace(/\.svelte$/i, '');
		for (const field of fields) {
			const hasForbiddenAny = /\bany\b/.test(field.type);
			const hasForbiddenUnknown = /\bunknown\b/.test(field.type) && !field.type.includes('=>');
			if (hasForbiddenAny || hasForbiddenUnknown) {
				issues.push(
					`Unsupported or ambiguous Svelte prop contract: ${path} prop "${field.name}": ${field.type} is not allowed; declare concrete field types (no any/unknown) or import ${compName}Props from './${compName}.types'`
				);
			}
		}
	}
	for (const st of plan.states ?? []) {
		if ('notApplicable' in st || !st.fixtureProps) continue;
		const stateProps = st.fixtureProps[path];
		if (!stateProps || typeof stateProps !== 'object') continue;
		for (const [propName, value] of Object.entries(stateProps)) {
			const received = valueTypeName(value);
			if (fields) {
				const field = fields.find((f) => f.name === propName);
				if (field && field.type !== 'unknown' && !matchesFieldType(field.type, value)) {
					issues.push(
						`Visual fixture prop type mismatch (state="${st.name}", prop="${propName}", expected="${field.type}", received="${received}"); widen its $props() type (e.g. ${field.type} | null)`
					);
				}
			} else if (value === null) {
				const objDefault = new RegExp(`\\b${propName}\\s*=\\s*\\{\\s*\\}`).test(source);
	const hasNullDefault = new RegExp(`\\b${propName}\\s*=\\s*null\\b`).test(source);
				if (objDefault) {
					issues.push(
						`Visual fixture prop type mismatch (state="${st.name}", prop="${propName}", expected="non-null object", received="null"); type ${propName} as "| null" and default ${propName} = null`
					);
				} else if (usesImportedPropsType && !hasNullDefault) {
					issues.push(
						`Visual fixture prop type mismatch (state="${st.name}", prop="${propName}", expected="imported non-nullable Props type", received="null"); declare an inline $props() type with "${propName}?: ... | null" instead of importing a fixed non-nullable .types interface`
					);
				}
			}
		}
	}
}

function checkTemplateDateFormatting(
	fragment: AST.Fragment,
	formatHelpers: ReadonlySet<string>,
	safeCalls: Set<object>,
	issues: string[]
) {
	walk(fragment, (n) => {
		if (n.type === 'CallExpression') {
			const callee = n.callee as Record<string, unknown> | undefined;
			if (callee?.type === 'Identifier' && typeof callee.name === 'string' && formatHelpers.has(callee.name)) {
				safeCalls.add(n);
				return;
			}
			if (callee?.type === 'MemberExpression' && callee.computed !== true) {
				const prop = (callee.property as Record<string, unknown> | undefined)?.name;
				const args = Array.isArray(n.arguments) ? (n.arguments as Array<Record<string, unknown>>) : [];
				if (prop === 'toISOString') {
					issues.push('Do not call .toISOString() in templates; import { timeLabel } from "$reports/helpers/strings/formatTime" and call {timeLabel(value)}');
				}
				if (
					(prop === 'slice' || prop === 'substring') &&
					args.length >= 2 &&
					args[0]?.type === 'Literal' &&
					args[0].value === 0 &&
					args[1]?.type === 'Literal' &&
					args[1].value === 10
				) {
					issues.push('Do not format dates with .slice(0, 10); import { timeLabel } from "$reports/helpers/strings/formatTime" and call {timeLabel(value)}');
				}
			}
		}
		if (n.type === 'ExpressionTag') {
			const expr = n.expression as Record<string, unknown> | undefined;
			if (expr?.type === 'Identifier' && typeof expr.name === 'string' && ISO_PROP_NAME_RE.test(expr.name)) {
				issues.push(`Raw ISO date field {${expr.name}} rendered without formatting; import { timeLabel } from "$reports/helpers/strings/formatTime" and render {timeLabel(${expr.name})}`);
			}
			if (expr?.type === 'MemberExpression' && expr.computed !== true) {
				const prop = (expr.property as Record<string, unknown> | undefined)?.name;
				if (typeof prop === 'string' && ISO_PROP_NAME_RE.test(prop)) {
					issues.push(`Raw ISO date field {*.${prop}} rendered without formatting; import { timeLabel } from "$reports/helpers/strings/formatTime" and render {timeLabel(...)}`);
				}
			}
		}
	});
}

function sourceBindings(
	source: string,
	expected: Set<string>,
	routes: Map<string, string[]>,
	context: {
		path: string;
		plan: z.infer<typeof wiring>;
		pinnedProps?: ReadonlySet<string>;
		catalogPinnedProps?: ReadonlyMap<string, ReadonlySet<string>>;
		parentPassedProps?: ReadonlySet<string>;
		parentPassedHrefs?: ReadonlySet<string>;
		companionCss?: string;
	}
) {
	const shell = isShellPath(context.path);
	const wrapper = isWrapperPath(context.path);
	const doc = parse(source, { modern: true });
	if (doc.module) throw Error();
	const {
		props,
		imported,
		defaulted,
		localStates,
		formatHelpers,
		interactiveInfo,
		shellNavConsts,
		shellHelpers,
		shellDerivedNames,
		shellPathnameUsed
	} = declared(
		source,
		context.path,
		context.plan.target,
		Boolean(context.pinnedProps),
		shell,
		planNeedsLocalUiState(context.plan, context.path)
	);
	const seen = new Set<string>();
	const issues: string[] = [];
	const scopeIds = new Set([
		...props,
		...localStates,
		...interactiveInfo.derivedNames,
		...interactiveInfo.localHandlers.keys(),
		...interactiveInfo.bindRefs,
		...formatHelpers,
		...shellNavConsts.keys(),
		...shellHelpers,
		...shellDerivedNames
	]);
	checkTemplateScope(doc.fragment, scopeIds, issues);
	checkStaticDataLiterals(doc.fragment, issues);
	checkHollowUiSource({
		path: context.path,
		fragment: doc.fragment,
		declaredProps: props,
		bindings: context.plan.bindings,
		issues
	});
	checkStateFixturePropTypes(source, context.path, context.plan, issues);
	const safeCalls = new Set<object>();
	checkTemplateDateFormatting(doc.fragment, formatHelpers, safeCalls, issues);
	const safeArrows = new Set<object>();
	const safeEvents = new Set<object>();
	const safeAssignments = new Set<object>();
	const safeNews = new Set<object>();
	const safeBinds = new Set<object>();
	const handlerActionBindings = new Map<object, string>();
	const plannedRouteHrefs = new Set(routes.keys());
	const expectedFields = new Set(
		[...expected].filter((k) => k.startsWith('field ')).map((k) => k.slice('field '.length))
	);
	const nonScalar = nonScalarFieldKinds(context.plan, context.path);
	walk(doc.fragment, (n) => {
		if (
			n.type === 'MemberExpression' &&
			n.optional !== true &&
			n.computed !== true &&
			(n.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
			(n.property as Record<string, unknown> | undefined)?.type === 'Identifier' &&
			(n.property as Record<string, unknown>).name === 'length'
		) {
			const prop = String((n.object as Record<string, unknown>).name ?? '');
			if (nonScalar.get(prop) === 'array' && !defaulted.has(prop)) {
				issues.push(
					`Prop "${prop}" is read as ${prop}.length without a static default in $props() (would throw TypeError when mounted with no props; add ${prop} = [] in $props() or use (${prop} ?? []).length)`
				);
			}
		}
	});
	const actionProps = new Set(
		context.plan.bindings.filter((b) => b.component === context.path && b.kind === 'action').map((b) => b.prop)
	);
	const allDeclaredActionProps = new Set(
		context.plan.bindings
			.filter((b) => b.kind === 'action' && props.has(b.prop))
			.map((b) => b.prop)
	);
	const forwardedSafeActions = new Set<string>();
	checkDesignStyling(source, doc, context, issues);
	checkBoundFieldLiterals(doc.fragment, context.plan.bindings, context.path, issues);
	collectSafeRowActions(
		doc.fragment,
		expected,
		{ calls: safeCalls, arrows: safeArrows, events: safeEvents, forwardedActions: forwardedSafeActions },
		expectedFields,
		allDeclaredActionProps
	);
	collectSafeShellNodes(doc.fragment, localStates, expected, {
		calls: safeCalls,
		arrows: safeArrows,
		events: safeEvents,
		assignments: safeAssignments,
		news: safeNews
	});
	if (planNeedsLocalUiState(context.plan, context.path)) {
		collectSafeInteractiveTemplateNodes(doc.fragment, interactiveInfo, props, {
			calls: safeCalls,
			arrows: safeArrows,
			events: safeEvents,
			assignments: safeAssignments,
			binds: safeBinds,
			handlerActionBindings
		});
	}
	const taskLinks = routes.has('/tasks/:id') && context.path.endsWith('/HubTasksPage.svelte') && expected.has('field tasks')
		? plannedTaskLinks(doc.fragment,safeCalls) : new Set<object>();
	const usedRouteProps = new Set<string>();
	const dynamicRoutes = context.path.endsWith('/HubTasksPage.svelte')
		? new Map<object, string>()
		: plannedDynamicRouteLinks(doc.fragment, plannedRouteHrefs, props, safeCalls, usedRouteProps);
	checkExplorerSource({
		target: context.plan.target,
		fragment: doc.fragment,
		dynamicRoutes,
		issues
	});
	const forwarded = new Set<string>();
	let slotRenders = 0;
	let rawH1Count = 0;
	let pageHeadingCount = 0;
	let pageHeadingEmptyTitle = false;
	let pathnameUsed = shellPathnameUsed;
	const safeHtmlTags = new Set<object>();
	const shellNavAnchors = new Map<object, readonly string[]>();
	if (shell && shellNavConsts.size > 0) {
		const collectShellNavLoop = (node: unknown, activeNav?: { alias: string; hrefs: string[]; hasSafeSvgIcons: boolean }): void => {
			if (!node || typeof node !== 'object') return;
			if (Array.isArray(node)) {
				for (const item of node) collectShellNavLoop(item, activeNav);
				return;
			}
			const n = node as Record<string, unknown>;
			if (n.type === 'EachBlock') {
				const expr = n.expression as Record<string, unknown> | undefined;
				let navName = '';
				if (expr?.type === 'Identifier' && typeof expr.name === 'string') {
					navName = expr.name;
				} else if (
					expr?.type === 'CallExpression' &&
					(expr.callee as Record<string, unknown> | undefined)?.type === 'MemberExpression' &&
					((expr.callee as Record<string, unknown>).object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
					((expr.callee as Record<string, unknown>).property as Record<string, unknown> | undefined)?.name === 'slice' &&
					Array.isArray(expr.arguments) &&
					expr.arguments.every((a: Record<string, unknown>) => a?.type === 'Literal' && typeof a.value === 'number')
				) {
					navName = String(((expr.callee as Record<string, unknown>).object as Record<string, unknown>).name ?? '');
					if (shellNavConsts.has(navName)) safeCalls.add(expr);
				}
				const navEntry = shellNavConsts.get(navName);
				const alias =
					(n.context as Record<string, unknown> | undefined)?.type === 'Identifier'
						? String((n.context as Record<string, unknown>).name)
						: '';
				if (navEntry && alias) {
					collectShellNavLoop(n.body, { alias, ...navEntry });
					return;
				}
			}
			if (activeNav && n.type === 'RegularElement' && n.name === 'a' && Array.isArray(n.attributes)) {
				const hrefAttr = (n.attributes as Array<Record<string, unknown>>).find(
					(a) => a.type === 'Attribute' && a.name === 'href'
				);
				const val = (
					hrefAttr ? (Array.isArray(hrefAttr.value) ? hrefAttr.value[0] : hrefAttr.value) : undefined
				) as Record<string, unknown> | undefined;
				const ex = val?.type === 'ExpressionTag' ? (val.expression as Record<string, unknown>) : undefined;
				if (
					ex?.type === 'MemberExpression' &&
					(ex.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
					(ex.object as Record<string, unknown>).name === activeNav.alias &&
					(ex.property as Record<string, unknown> | undefined)?.name === 'href'
				) {
					shellNavAnchors.set(n, activeNav.hrefs);
				}
			}
			if (activeNav?.hasSafeSvgIcons && n.type === 'RegularElement' && n.name === 'svg') {
				const frag = n.fragment as { nodes?: Array<Record<string, unknown>> } | undefined;
				for (const ch of frag?.nodes ?? []) {
					if (ch?.type === 'HtmlTag') {
						const ex = ch.expression as Record<string, unknown> | undefined;
						if (
							ex?.type === 'MemberExpression' &&
							(ex.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
							(ex.object as Record<string, unknown>).name === activeNav.alias &&
							(ex.property as Record<string, unknown> | undefined)?.name === 'icon'
						) {
							safeHtmlTags.add(ch);
						}
					}
				}
			}
			for (const [k, v] of Object.entries(n)) {
				if (!['loc', 'metadata', 'parent'].includes(k)) collectShellNavLoop(v, activeNav);
			}
		};
		collectShellNavLoop(doc.fragment);
	}
	const elementEachAliases = collectEachAliases(doc.fragment, expectedFields);
	walk(doc.fragment, (n) => {
		if (n.type === 'Fragment' && Array.isArray(n.nodes)) {
			for (const child of n.nodes as Array<Record<string, unknown>>) {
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
					if (actionProps.has(name))
						issues.push(`Action prop rendered as text (${name} prints function source like "() => {}"); bind actions only to onclick, never inside {${name}} text`);
				}
			}
		}
		if (n.type === 'Component') {
			const name = String(n.name ?? '');
			if (name === 'PageHeading') {
				pageHeadingCount++;
				const attrs = (n.attributes as AST.Attribute[] | undefined) ?? [];
				const titleAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'title');
				if (titleAttr && Array.isArray(titleAttr.value) && titleAttr.value.length === 0)
					pageHeadingEmptyTitle = true;
				if (
					titleAttr &&
					Array.isArray(titleAttr.value) &&
					titleAttr.value.length === 1 &&
					titleAttr.value[0]?.type === 'Text' &&
					!String((titleAttr.value[0] as { data?: string }).data ?? '').trim()
				)
					pageHeadingEmptyTitle = true;
			}
			if (!imported.has(name)) issues.push('Undeclared component ' + name);
			else {
				forwardedProps(n, forwarded);
				const compAttrs = ((n.attributes as AST.Attribute[] | undefined) ?? []).filter((a) => a.type === 'Attribute');
				const compHrefAttr = compAttrs.find((a) => a.name === 'href');
				if (compHrefAttr) {
					const compHref = literal(compHrefAttr);
					if (!compHref) {
						issues.push(
							`Unsafe dynamic href prop passed to ${name}; pass a literal planned route string (e.g. href="/tasks") or a recognized row link`
						);
					} else if (isSafePlainRoute(compHref, plannedRouteHrefs) && routes.get(compHref)?.length) {
						mark(seen, routes.get(compHref)!.shift()!, issues);
					}
				}
			}
		}
		if (n.type === 'RenderTag') {
			const call = shell || wrapper ? safeChildrenCall(n) : undefined;
			if (call) {
				safeCalls.add(call);
				slotRenders++;
			} else issues.push('Hand-written glue: RenderTag');
		}
		if (n.type === 'Identifier' && n.name === 'pathname') pathnameUsed = true;
		if (n.type === 'RegularElement') {
			if (n.name === 'h1') rawH1Count++;
			controls(n as unknown as AST.RegularElement, seen, issues, {
				routes,
				plannedRouteHrefs,
				shell,
				taskLink: taskLinks.has(n),
				dynamicRoute: dynamicRoutes.get(n),
				safeEvents,
				safeBinds,
				handlerActionBindings,
				expectedFields,
				expectedActions: actionProps,
				interactiveLocalActions: planNeedsLocalUiState(context.plan, context.path),
				eachAliases: elementEachAliases.get(n),
				statePropOrigin: interactiveInfo.statePropOrigin,
				parentPassedProps: context.parentPassedProps,
				parentPassedHrefs: context.parentPassedHrefs,
				allPlanRouteHrefs: new Set(
					context.plan.bindings.filter((b) => b.kind === 'route').map((b) => b.route ?? b.step)
				),
				shellNavHrefs: shellNavAnchors.get(n)
			});
		}
		if (
			!(n.type === 'CallExpression' && safeCalls.has(n)) &&
			!(n.type === 'ArrowFunctionExpression' && safeArrows.has(n)) &&
			!(n.type === 'AssignmentExpression' && safeAssignments.has(n)) &&
			!(n.type === 'NewExpression' && safeNews.has(n)) &&
			!(n.type === 'BindDirective' && safeBinds.has(n)) &&
			!(n.type === 'HtmlTag' && safeHtmlTags.has(n)) &&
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
			issues.push(formatGlueIssue(n));
	});
	const used = usedCatalogComponents(doc.fragment, walk);
	const planRequiresPageHeading =
		!shell &&
		context.path.includes('/pages/') &&
		(context.plan.components ?? []).some((c) => c.component.endsWith('/PageHeading.svelte'));
	if (planRequiresPageHeading && pageHeadingCount !== 1) {
		issues.push(
			`Page plan includes PageHeading, so this page must import and render exactly one <PageHeading ... /> (found ${pageHeadingCount}).`
		);
	}
	if (pageHeadingEmptyTitle) {
		issues.push(
			'<PageHeading> has an empty literal title=""; pass a non-empty title prop or fallback expression.'
		);
	}
	if (used.has('PageHeading') && rawH1Count > 0) {
		issues.push(
			'Page composes <PageHeading> which already renders the page <h1>; remove the duplicate raw <h1> element from the page template (passing title={...} to <PageHeading> satisfies the title field binding).'
		);
	}
	for (const name of imported.keys())
		if (!used.has(name)) issues.push('Unused catalog component import ' + name);
	for (const key of seen) {
		const [, prop] = key.split(' ');
		if (!expected.has(key) && !context.pinnedProps?.has(prop)) issues.push('Undeclared ' + key);
	}
	for (const rp of usedRouteProps) {
		if (expected.has('field ' + rp)) seen.add('field ' + rp);
	}
	for (const origin of interactiveInfo.statePropOrigin.values()) {
		if (/^(?:initialStatus|projectId|taskId|itemId|partId)$/i.test(origin) && expected.has('field ' + origin)) {
			seen.add('field ' + origin);
		}
	}
	for (const key of expected) {
		const [kind, prop] = key.split(' ');
		if (!seen.has(key) && kind === 'field' && imported.size > 0 && forwarded.has(prop)) {
			seen.add(key);
		}
		if (!seen.has(key) && kind === 'action' && imported.size > 0 && (forwarded.has(prop) || forwardedSafeActions.has(prop))) {
			seen.add(key);
		}
		if (!seen.has(key)) issues.push('Missing ' + key);
		else if (key.startsWith('route ')) props.delete(prop);
		else if (!props.delete(prop)) issues.push('Missing ' + key);
	}
	if (shell) {
		if (!props.delete('children')) issues.push('Missing slot children');
		if (!props.delete('pathname')) issues.push('Missing pathname');
		else if (!pathnameUsed) issues.push('Unwired pathname');
		if (slotRenders !== 1) issues.push('Slot render children?.() must appear exactly once');
	} else if (wrapper) {
		props.delete('children');
		if (slotRenders > 1) issues.push('Slot render children?.() must appear at most once');
	}
	const importedPaths = new Set(imported.values());
	for (const prop of props)
		if (
			!context.pinnedProps?.has(prop) &&
			!context.parentPassedProps?.has(prop) &&
			!forwardedSafeActions.has(prop) &&
			!isForwardedCatalogProp(prop, forwarded, importedPaths, context.plan.bindings, context.catalogPinnedProps)
		)
			issues.push('Unmapped prop ' + prop);
	return issues;
}
export function verifyUi(
	plan: z.infer<typeof wiring>,
	code: unknown,
	approved?: unknown,
	pinnedCatalogProps?: ReadonlyMap<string, ReadonlySet<string>>,
	reusedPaths?: ReadonlySet<string>
) {
	const issues = [...plan.issues];
	const paths = new Set(plan.bindings.map((b) => b.component));
	if (reusedPaths) for (const p of reusedPaths) paths.delete(p);
	const seen = new Set<string>();
	let files: z.infer<typeof wave>['files'];
	try {
		files = wave.parse(JSON.parse(z.string().parse(code))).files;
	} catch {
		return [...issues, 'Invalid UI file bundle. Expected JSON with Svelte files.'];
	}
	const allPaths = [...files.map((f) => f.path), ...(reusedPaths ?? [])];
	issues.push(...compositionSourceIssues(plan.target, allPaths));
	issues.push(...gallerySourceIssues(plan.target, allPaths));
	const parentPassedByChild = new Map<string, Set<string>>();
	const parentPassedHrefsByChild = new Map<string, Set<string>>();
	const parentHasDynamicHrefByChild = new Set<string>();
	for (const { path, content } of files) {
		if (!path.includes('/pages/') && !/Page\.svelte$/i.test(path)) continue;
		try {
			const parsedDoc = parse(content, { modern: true });
			const allowedCatalog = approvedCatalogComponents(plan.target);
			const localImports = new Map<string, string>();
			for (const stmt of uiInstance(content)?.statements ?? []) {
				if (!ts.isImportDeclaration(stmt)) continue;
				const m = matchCatalogImport(stmt, path, allowedCatalog);
				if (m) localImports.set(m.name, canonicalComponentPath(m.component));
			}
			walk(parsedDoc.fragment, (n) => {
				if (n.type !== 'Component' || typeof n.name !== 'string') return;
				const childPath = localImports.get(n.name);
				if (!childPath) return;
				const set = parentPassedByChild.get(childPath) ?? new Set<string>();
				const hrefSet = parentPassedHrefsByChild.get(childPath) ?? new Set<string>();
				for (const attr of (Array.isArray(n.attributes) ? n.attributes : []) as Array<Record<string, unknown>>) {
					if (attr?.type === 'Attribute' && typeof attr.name === 'string') {
						set.add(attr.name);
						if (attr.name === 'href') {
							const lit = literal(attr as unknown as AST.Attribute);
							if (lit) hrefSet.add(lit);
							else parentHasDynamicHrefByChild.add(childPath);
						}
					}
				}
				parentPassedByChild.set(childPath, set);
				if (hrefSet.size) parentPassedHrefsByChild.set(childPath, hrefSet);
			});
		} catch {
			// Individual file parse errors are reported below.
		}
	}
	const plannedSveltePaths = new Set(paths);
	const companionCssByOwner = new Map<string, string[]>();
	const svelteFiles: typeof files = [];
	for (const file of files) {
		const owner = companionOwnerSveltePath(file.path, plannedSveltePaths);
		if (owner) {
			if (seen.has(file.path)) issues.push('Duplicate component ' + file.path);
			seen.add(file.path);
			issues.push(...companionFileIssues(file.path, file.content));
			if (file.path.endsWith('.css')) {
				companionCssByOwner.set(owner, [...(companionCssByOwner.get(owner) ?? []), file.content]);
			}
			continue;
		}
		svelteFiles.push(file);
	}
	for (const { path, content } of svelteFiles) {
		if (reusedPaths?.has(path)) {
			issues.push(`${path} — Reused catalog component is read-only at plan commit and must not be rewritten in a page build`);
			continue;
		}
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
				issues.push(
					...checkPageBoundary(
						content,
						walk,
						plan.bindings.map((b) => b.selector)
					)
				);
			const findings = approved
				? draftBindings(content, path, plan, { approved, walk, literal })
				: sourceBindings(content, expected, routes, {
						path,
						plan,
						pinnedProps: pinnedCatalogProps?.get(path),
						catalogPinnedProps: pinnedCatalogProps,
						parentPassedProps: parentPassedByChild.get(path),
						parentPassedHrefs: parentHasDynamicHrefByChild.has(path) ? undefined : parentPassedHrefsByChild.get(path),
						companionCss: companionCssByOwner.get(path)?.join('\n')
					});
			for (const issue of findings) issues.push(path + ' — ' + issue);
			issues.push(...checkDlBaseStyleOverride(path, content));
		} catch (error) {
			const detail = error instanceof Error && error.message.trim() ? error.message.trim() : '';
			issues.push(
				path +
					(detail
						? ' — ' + detail
						: approved
							? ' — Invalid Svelte syntax or unsupported $props pattern. Use typed object destructuring.'
							: ' — hand-written glue or unsupported component source')
			);
		}
	}
	issues.push(...checkGlobalImportantChildOverride(files));
	if (!approved) {
		issues.push(...checkHollowFormBundle(files, plan));
		issues.push(...catalogFixturePropShapeIssues(process.cwd(), plan));
		issues.push(...catalogPassedPropIssues(process.cwd(), plan, files));
	}
	for (const path of paths) issues.push('Missing component ' + path);
	return [...new Set(issues)].slice(0, 100);
}
