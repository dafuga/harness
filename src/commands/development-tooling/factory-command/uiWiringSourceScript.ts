import ts from 'typescript';
import {
	approvedCatalogComponents,
	bareRepoImportHint,
	canonicalComponentPath,
	matchCatalogImport,
	relativeImportSpecifier
} from './uiWiringComposition';
import { uiInstance } from './factoryUiProps';
import { parseShellLocalToggleState } from './uiWiringShellRules';
import {
	isInteractiveComponent,
	parseInteractiveScriptStatement,
	validateInteractiveStatements,
	type InteractiveScriptInfo
} from './uiInteractiveScriptRules';
import {
	matchCompanionCssImport,
	matchShellAppStateImport,
	parseShellDerivedBy,
	parseShellNavItemsConst,
	parseShellRoutePathnameHelper
} from './uiWiringShellScript';
import { propNames, scriptRuleError, typeOnly } from './uiWiringSourceProps';
import type { DeclaredScriptInfo, UiWiringPlan } from './uiWiringSource.types';

const FORMAT_TIME_SPEC_RE =
	/^['"](?:\$reports\/helpers\/strings\/formatTime|(?:\.\.\/)+helpers\/strings\/formatTime)(?:\.ts)?['"]$/;
const FORMAT_TIME_NAMES = new Set(['formatTime', 'timeLabel', 'displayTime']);

export function isShellPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Shell');
}

export function isWrapperPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Frame');
}

function matchFormatTimeImport(s: ts.ImportDeclaration): string[] | undefined {
	if (!FORMAT_TIME_SPEC_RE.test(s.moduleSpecifier.getText())) return undefined;
	const named = s.importClause?.namedBindings;
	if (!named || !ts.isNamedImports(named) || !named.elements.length) return undefined;
	const out: string[] = [];
	for (const el of named.elements) {
		if (el.propertyName || !FORMAT_TIME_NAMES.has(el.name.text)) return undefined;
		out.push(el.name.text);
	}
	return out;
}

export function planNeedsLocalUiState(plan: UiWiringPlan, path: string): boolean {
	return isInteractiveComponent(plan, path);
}

function handleImportStatement(
	file: ts.SourceFile,
	s: ts.ImportDeclaration,
	path: string,
	shell: boolean,
	allowed: ReturnType<typeof approvedCatalogComponents>,
	imported: Map<string, string>,
	formatHelpers: Set<string>
): void {
	if (shell && matchShellAppStateImport(s)) return;
	if (matchCompanionCssImport(s, path)) return;
	const fmtNames = matchFormatTimeImport(s);
	if (fmtNames) {
		for (const fn of fmtNames) formatHelpers.add(fn);
		return;
	}
	if (ts.isStringLiteral(s.moduleSpecifier)) {
		const bareHint = bareRepoImportHint(path, s.moduleSpecifier.text, allowed);
		if (bareHint) scriptRuleError(file, s, bareHint);
	}
	const match = matchCatalogImport(s, path, allowed);
	if (!match || imported.has(match.name)) {
		const allowedWithPaths =
			allowed.map((c) => `${c.name} ("${relativeImportSpecifier(path, c.component)}")`).join(', ') || 'none';
		scriptRuleError(file, s, `unapproved or duplicate import; only type-only imports and approved catalog components [${allowedWithPaths}] are allowed`);
	}
	imported.set(match.name, canonicalComponentPath(match.component));
}

function handleShellStatement(
	file: ts.SourceFile,
	s: ts.Statement,
	state: Pick<DeclaredScriptInfo, 'localStates' | 'props' | 'shellNavConsts' | 'shellHelpers' | 'shellDerivedNames' | 'shellPathnameUsed'>
): boolean {
	const stateName = parseShellLocalToggleState(s, false);
	if (stateName) {
		if (state.localStates.has(stateName) || state.props.has(stateName)) {
			scriptRuleError(file, s, `duplicate local state "${stateName}"`);
		}
		state.localStates.add(stateName);
		return true;
	}
	const navConst = parseShellNavItemsConst(s);
	if (navConst) {
		state.shellNavConsts.set(navConst.name, { hrefs: navConst.hrefs, hasSafeSvgIcons: navConst.hasSafeSvgIcons });
		return true;
	}
	const helperName = parseShellRoutePathnameHelper(s);
	if (helperName) {
		state.shellHelpers.add(helperName);
		return true;
	}
	const derivedRes = parseShellDerivedBy(s, state.shellHelpers);
	if (derivedRes) {
		state.shellDerivedNames.add(derivedRes.name);
		if (derivedRes.readsPathname) state.shellPathnameUsed = true;
		return true;
	}
	return false;
}

export function declared(
	source: string,
	path: string,
	target: string,
	allowDefaults = false,
	shell = false,
	allowPlannedLocalState = false
): DeclaredScriptInfo {
	const file = uiInstance(source);
	const allowed = approvedCatalogComponents(target);
	const localStates = new Set<string>();
	const interactiveInfo: InteractiveScriptInfo = {
		localStates,
		derivedNames: new Set<string>(),
		localHandlers: new Map<string, Set<string>>(),
		bindRefs: new Set<string>(),
		statePropOrigin: new Map<string, string>()
	};
	const info: DeclaredScriptInfo = {
		props: new Set<string>(),
		imported: new Map<string, string>(),
		defaulted: new Set<string>(),
		localStates,
		formatHelpers: new Set<string>(),
		interactiveInfo,
		shellNavConsts: new Map(),
		shellHelpers: new Set<string>(),
		shellDerivedNames: new Set<string>(),
		shellPathnameUsed: false
	};
	const interactiveStmts: ts.Statement[] = [];
	const onErr = (node: ts.Node, message: string): never => scriptRuleError(file!, node, message);
	for (const s of file?.statements ?? []) {
		if (typeOnly(s, allowDefaults)) continue;
		if (ts.isImportDeclaration(s)) {
			handleImportStatement(file!, s, path, shell, allowed, info.imported, info.formatHelpers);
			continue;
		}
		if (shell && handleShellStatement(file!, s, info)) continue;
		if (!shell && allowPlannedLocalState && parseInteractiveScriptStatement(file!, s, interactiveInfo, onErr)) {
			interactiveStmts.push(s);
			continue;
		}
		for (const { name: key, hasDefault } of propNames(file!, s, allowDefaults)) {
			if (info.props.has(key) || info.localStates.has(key)) scriptRuleError(file!, s, `duplicate prop "${key}" in $props()`);
			info.props.add(key);
			if (hasDefault) info.defaulted.add(key);
		}
	}
	if (allowPlannedLocalState && interactiveStmts.length > 0 && file) {
		const allowedCallees = new Set([...info.props, ...interactiveInfo.localHandlers.keys(), ...info.formatHelpers]);
		validateInteractiveStatements(file, interactiveStmts, allowedCallees, onErr);
	}
	return info;
}
