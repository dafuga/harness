import ts from 'typescript';
import { resolveCompanionCssImport } from './uiComponentCompanions';

const SAFE_SVG_ICON_FORBIDDEN_RE =
	/<(?:script|iframe|object|embed|foreignObject|image|a|style)\b|on[a-z]+\s*=|javascript:/i;
const SAFE_SVG_ICON_TAG_RE = /^<(?:path|rect|circle|ellipse|line|polyline|polygon|g)\b/i;

const SHELL_DERIVED_FORBIDDEN_IDS = new Set([
	'fetch',
	'window',
	'document',
	'globalThis',
	'eval',
	'Function',
	'XMLHttpRequest',
	'WebSocket',
	'localStorage',
	'sessionStorage',
	'navigator',
	'location',
	'setTimeout',
	'setInterval'
]);

const SHELL_DERIVED_PURE_METHODS = new Set([
	'split',
	'filter',
	'find',
	'some',
	'every',
	'map',
	'includes',
	'startsWith',
	'endsWith',
	'trim',
	'toLowerCase',
	'toUpperCase',
	'slice',
	'replace',
	'indexOf',
	'at'
]);

/** Allow `import { page } from '$app/state';` in shell components only. */
export function matchShellAppStateImport(s: ts.ImportDeclaration): boolean {
	if (!ts.isStringLiteral(s.moduleSpecifier) || s.moduleSpecifier.text !== '$app/state') return false;
	const clause = s.importClause;
	if (!clause || clause.name || clause.isTypeOnly) return false;
	const named = clause.namedBindings;
	if (!named || !ts.isNamedImports(named) || named.elements.length !== 1) return false;
	const el = named.elements[0];
	return !el.propertyName && el.name.text === 'page';
}

/** Allow side-effect `import './<Base>.css'` / `import './<Base>.<suffix>.css'` for companion stylesheets. */
export function matchCompanionCssImport(
	s: ts.ImportDeclaration,
	sveltePath: string
): string | undefined {
	if (s.importClause) return undefined;
	if (!ts.isStringLiteral(s.moduleSpecifier)) return undefined;
	return resolveCompanionCssImport(s.moduleSpecifier.text, sveltePath);
}

function isStaticLiteral(expr: ts.Expression): boolean {
	return (
		ts.isStringLiteral(expr) ||
		ts.isNoSubstitutionTemplateLiteral(expr) ||
		ts.isNumericLiteral(expr) ||
		expr.kind === ts.SyntaxKind.TrueKeyword ||
		expr.kind === ts.SyntaxKind.FalseKeyword ||
		expr.kind === ts.SyntaxKind.NullKeyword
	);
}

/** Allow `const navItems: readonly HubShellNavItem[] = [ { id, href, label, icon }, ... ]` in shell components. */
export function parseShellNavItemsConst(
	s: ts.Statement
): { name: string; hrefs: string[]; hasSafeSvgIcons: boolean } | undefined {
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length) {
		return undefined;
	}
	const decl = s.declarationList.declarations[0];
	if (!ts.isIdentifier(decl.name) || !decl.initializer) return undefined;
	let init: ts.Expression = decl.initializer;
	if (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) init = init.expression;
	if (!ts.isArrayLiteralExpression(init) || init.elements.length === 0) return undefined;
	const hrefs: string[] = [];
	let sawIcon = false;
	let allIconsSafe = true;
	for (const elem of init.elements) {
		if (!ts.isObjectLiteralExpression(elem)) return undefined;
		for (const prop of elem.properties) {
			if (!ts.isPropertyAssignment(prop)) return undefined;
			const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : '';
			if (!key || !isStaticLiteral(prop.initializer)) return undefined;
			if (key === 'href' && ts.isStringLiteral(prop.initializer)) {
				hrefs.push(prop.initializer.text);
			}
			if (key === 'icon' && ts.isStringLiteral(prop.initializer)) {
				sawIcon = true;
				const markup = prop.initializer.text.trim();
				if (SAFE_SVG_ICON_FORBIDDEN_RE.test(markup) || !SAFE_SVG_ICON_TAG_RE.test(markup)) {
					allIconsSafe = false;
				}
			}
		}
	}
	return { name: decl.name.text, hrefs, hasSafeSvgIcons: sawIcon && allIconsSafe };
}

/** Allow `function routePathname() { try { return page.url.pathname; } catch { return undefined; } }` in shell. */
export function parseShellRoutePathnameHelper(s: ts.Statement): string | undefined {
	if (!ts.isFunctionDeclaration(s) || !s.name || s.parameters.length !== 0 || !s.body) {
		return undefined;
	}
	if (s.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return undefined;
	if (s.body.statements.length !== 1) return undefined;
	const stmt = s.body.statements[0];
	if (!ts.isTryStatement(stmt) || !stmt.catchClause) return undefined;
	if (stmt.tryBlock.statements.length !== 1 || stmt.catchClause.block.statements.length !== 1) {
		return undefined;
	}
	const tryRet = stmt.tryBlock.statements[0];
	const catchRet = stmt.catchClause.block.statements[0];
	if (!ts.isReturnStatement(tryRet) || !tryRet.expression || !ts.isReturnStatement(catchRet)) {
		return undefined;
	}
	const tryText = tryRet.expression.getText().replace(/\s+/g, '');
	if (tryText !== 'page.url.pathname' && tryText !== 'page?.url?.pathname') return undefined;
	const catchText = catchRet.expression?.getText().replace(/\s+/g, '') ?? 'undefined';
	if (catchText !== 'undefined' && catchText !== 'null') return undefined;
	return s.name.text;
}

/** Allow `const activeNav = $derived.by(() => { ... })` (pure route derivation in shell). */
export function parseShellDerivedBy(
	s: ts.Statement,
	allowedCallees: ReadonlySet<string>
): { name: string; readsPathname: boolean } | undefined {
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length) {
		return undefined;
	}
	const decl = s.declarationList.declarations[0];
	if (!ts.isIdentifier(decl.name) || !decl.initializer || !ts.isCallExpression(decl.initializer)) {
		return undefined;
	}
	const calleeText = decl.initializer.expression.getText().replace(/\s+/g, '');
	if (calleeText !== '$derived.by' && calleeText !== '$derived') return undefined;
	if (decl.initializer.arguments.length !== 1) return undefined;
	const arg = decl.initializer.arguments[0];
	let safe = true;
	let readsPathname = false;
	const visit = (node: ts.Node): void => {
		if (!safe) return;
		if (ts.isIdentifier(node)) {
			if (SHELL_DERIVED_FORBIDDEN_IDS.has(node.text)) {
				safe = false;
				return;
			}
			if (node.text === 'pathname') readsPathname = true;
		}
		if (ts.isNewExpression(node) || ts.isAwaitExpression(node)) {
			safe = false;
			return;
		}
		if (ts.isCallExpression(node)) {
			const fn = node.expression;
			if (ts.isIdentifier(fn)) {
				if (!allowedCallees.has(fn.text) && fn.text !== 'Boolean' && fn.text !== 'String') {
					safe = false;
					return;
				}
			} else if (ts.isPropertyAccessExpression(fn)) {
				if (!SHELL_DERIVED_PURE_METHODS.has(fn.name.text)) {
					safe = false;
					return;
				}
			} else {
				safe = false;
				return;
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(arg);
	return safe ? { name: decl.name.text, readsPathname } : undefined;
}
