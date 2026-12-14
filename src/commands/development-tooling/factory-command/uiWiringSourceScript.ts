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
	resolveDerivedPropOrigins,
	validateInteractiveStatements,
	type InteractiveScriptInfo
} from './uiInteractiveScriptRules';
import { handleShellEscapeStatement } from './uiWiringShellEscape';
import {
	matchCompanionCssImport,
	matchShellAppStateImport,
	parseShellDerivedBy,
	parseShellNavItemsConst,
	parseShellRoutePathnameHelper
} from './uiWiringShellScript';
import { formatScriptRuleIssue, propNames, typeOnly } from './uiWiringSourceProps';
import type { DeclaredScriptInfo, UiWiringPlan } from './uiWiringSource.types';

const FORMAT_TIME_SPEC_RE =
	/^['"](?:\$reports\/helpers\/strings\/formatTime|(?:\.\.\/)+helpers\/strings\/formatTime)(?:\.ts)?['"]$/;
const FORMAT_TIME_NAMES = new Set(['formatTime', 'timeLabel', 'displayTime']);
const HUMANIZE_SPEC_RE =
	/^['"](?:\$reports\/helpers\/strings\/humanize|(?:\.\.\/)+helpers\/strings\/humanize)(?:\.ts)?['"]$/;
const HUMANIZE_NAMES = new Set(['statusLabel', 'humanize']);
const LINK_SEGMENTS_SPEC_RE =
	/^['"](?:\$reports\/utils\/strings\/linkSegments|(?:\.\.\/)+utils\/strings\/linkSegments)(?:\.ts)?['"]$/;
const LINK_SEGMENTS_NAMES = new Set(['linkSegments', 'hasWebLink']);

/** Single source of truth for reviewed helper imports allowed in generated Svelte scripts. */
export const ALLOWED_REVIEWED_HELPER_IMPORTS = [
	{ alias: '$reports/helpers/strings/formatTime', repoPath: 'packages/reports/src/helpers/strings/formatTime.ts', exports: [...FORMAT_TIME_NAMES] },
	{ alias: '$reports/helpers/strings/humanize', repoPath: 'packages/reports/src/helpers/strings/humanize.ts', exports: [...HUMANIZE_NAMES] },
	{ alias: '$reports/utils/strings/linkSegments', repoPath: 'packages/reports/src/utils/strings/linkSegments.ts', exports: [...LINK_SEGMENTS_NAMES] }
] as const;

export function isShellPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Shell');
}

export function isWrapperPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Frame');
}

function matchReviewedHelperImport(s: ts.ImportDeclaration): string[] | undefined {
	const spec = s.moduleSpecifier.getText();
	const allowed = FORMAT_TIME_SPEC_RE.test(spec)
		? FORMAT_TIME_NAMES
		: HUMANIZE_SPEC_RE.test(spec)
			? HUMANIZE_NAMES
			: LINK_SEGMENTS_SPEC_RE.test(spec)
				? LINK_SEGMENTS_NAMES
				: undefined;
	if (!allowed) return undefined;
	const named = s.importClause?.namedBindings;
	if (!named || !ts.isNamedImports(named) || !named.elements.length) return undefined;
	const out: string[] = [];
	for (const el of named.elements) {
		if (el.propertyName || !allowed.has(el.name.text)) return undefined;
		out.push(el.name.text);
	}
	return out;
}

export function planNeedsLocalUiState(plan: UiWiringPlan, path: string): boolean {
	return isInteractiveComponent(plan, path);
}

function handleImportStatement(
	s: ts.ImportDeclaration,
	path: string,
	shell: boolean,
	allowed: ReturnType<typeof approvedCatalogComponents>,
	imported: Map<string, string>,
	formatHelpers: Set<string>,
	onErr: (node: ts.Node, message: string) => void
): void {
	if (shell && matchShellAppStateImport(s)) return;
	if (matchCompanionCssImport(s, path)) return;
	const fmtNames = matchReviewedHelperImport(s);
	if (fmtNames) {
		for (const fn of fmtNames) formatHelpers.add(fn);
		return;
	}
	if (ts.isStringLiteral(s.moduleSpecifier)) {
		const bareHint = bareRepoImportHint(path, s.moduleSpecifier.text, allowed);
		if (bareHint) {
			onErr(s, bareHint);
			return;
		}
	}
	const match = matchCatalogImport(s, path, allowed);
	if (!match || imported.has(match.name)) {
		const allowedWithPaths =
			allowed.map((c) => `${c.name} ("${relativeImportSpecifier(path, c.component)}")`).join(', ') || 'none';
		onErr(
			s,
			`unapproved or duplicate import; only type-only imports, approved catalog components [${allowedWithPaths}], { formatTime, timeLabel, displayTime } from '$reports/helpers/strings/formatTime', { statusLabel, humanize } from '$reports/helpers/strings/humanize', and { linkSegments, hasWebLink } from '$reports/utils/strings/linkSegments' are allowed`
		);
		return;
	}
	imported.set(match.name, canonicalComponentPath(match.component));
}

function handleShellStatement(
	s: ts.Statement,
	state: Pick<
		DeclaredScriptInfo,
		'localStates' | 'props' | 'interactiveInfo' | 'shellNavConsts' | 'shellHelpers' | 'shellDerivedNames' | 'shellPathnameUsed'
	>,
	onErr: (node: ts.Node, message: string) => void
): boolean {
	const stateName = parseShellLocalToggleState(s, false);
	if (stateName) {
		if (state.localStates.has(stateName) || state.props.has(stateName)) {
			onErr(s, `duplicate local state "${stateName}"`);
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
	if (handleShellEscapeStatement(s, state, onErr)) return true;
	return false;
}

export function declared(
	source: string,
	path: string,
	target: string,
	allowDefaults = false,
	shell = false,
	allowPlannedLocalState = false,
	planBindings?: ReadonlyArray<{ component?: string }>
): DeclaredScriptInfo {
	const file = uiInstance(source);
	const allowed = approvedCatalogComponents(target, planBindings);
	const localStates = new Set<string>();
	const interactiveInfo: InteractiveScriptInfo = {
		localStates,
		derivedNames: new Set<string>(),
		localHandlers: new Map<string, Set<string>>(),
		bindRefs: new Set<string>(),
		statePropOrigin: new Map<string, string>(),
		rawStateDeps: new Map<string, Set<string>>(),
		derivedPropOrigins: new Map<string, Set<string>>()
	};
	const scriptIssues: string[] = [];
	const seenIssues = new Set<string>();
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
		shellPathnameUsed: false,
		scriptIssues
	};
	const interactiveStmts: ts.Statement[] = [];
	const onErr = (node: ts.Node, message: string): void => {
		const formatted = formatScriptRuleIssue(file!, node, message);
		if (!seenIssues.has(formatted)) {
			seenIssues.add(formatted);
			scriptIssues.push(formatted);
		}
	};
	for (const s of file?.statements ?? []) {
		if (typeOnly(s, allowDefaults)) continue;
		if (ts.isImportDeclaration(s)) {
			handleImportStatement(s, path, shell, allowed, info.imported, info.formatHelpers, onErr);
			continue;
		}
		if (shell && handleShellStatement(s, info, onErr)) continue;
		if (!shell && allowPlannedLocalState && parseInteractiveScriptStatement(file!, s, interactiveInfo, onErr)) {
			interactiveStmts.push(s);
			continue;
		}
		for (const { name: key, hasDefault } of propNames(file!, s, allowDefaults, onErr)) {
			if (info.props.has(key) || info.localStates.has(key)) onErr(s, `duplicate prop "${key}" in $props()`);
			info.props.add(key);
			if (hasDefault) info.defaulted.add(key);
		}
	}
	if (allowPlannedLocalState && interactiveStmts.length > 0 && file) {
		resolveDerivedPropOrigins(interactiveInfo, info.props);
		const allowedCallees = new Set([...info.props, ...interactiveInfo.localHandlers.keys(), ...info.formatHelpers]);
		validateInteractiveStatements(file, interactiveStmts, allowedCallees, onErr);
	}
	return info;
}
