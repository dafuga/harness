import { basename } from 'node:path';
import { resolvePlanFilterRules } from './uiWiringFilterRules';
import type { PlanBinding, PlanShape, PlanState } from './uiWiringPinPreflight.types';
import {
	designClasses,
	firstArrayRecord,
	firstObjectRecord,
	inferTsType,
	isArrayFixture,
	isObjectFixture,
	relativeImport
} from './uiWiringPinPreflightTypes';
import {
	formatSvelteFile,
	renderActionButtons,
	renderChildTag,
	renderCrumbNav,
	renderFirstArraySection,
	renderOverviewSections,
	renderPageHeadingLine,
	renderRemainingField,
	renderStandaloneRoutes,
	resolveProjectIdExpr,
	splitExplorerRoutes
} from './uiWiringPinPreflightBody';

const VALID_ID_RE = /^[A-Za-z_$][\w$]*$/;

type CollectedProps = {
	propTypes: Map<string, string>;
	fieldProps: string[];
	actionProps: string[];
	uiLocalActions: string[];
	uiLocalFields: string[];
	routeBindings: PlanBinding[];
};

function collectBindingProps(
	compPath: string,
	bindings: readonly PlanBinding[],
	fixtureValuesFor: (c: string, p: string) => unknown[]
): CollectedProps {
	const propTypes = new Map<string, string>();
	const fieldProps: string[] = [];
	const actionProps: string[] = [];
	const uiLocalActions: string[] = [];
	const uiLocalFields: string[] = [];
	for (const b of bindings) {
		if (b.kind === 'route' || !VALID_ID_RE.test(b.prop)) continue;
		if (b.kind === 'action') {
			(b.factory === 'ui-local' ? uiLocalActions : actionProps).push(b.prop);
			if (!propTypes.has(b.prop)) propTypes.set(b.prop, '() => void');
		} else if (b.kind === 'field') {
			(b.factory === 'ui-local' ? uiLocalFields : fieldProps).push(b.prop);
			if (!propTypes.has(b.prop)) propTypes.set(b.prop, inferTsType(fixtureValuesFor(compPath, b.prop)));
		}
	}
	return { propTypes, fieldProps, actionProps, uiLocalActions, uiLocalFields, routeBindings: bindings.filter((b) => b.kind === 'route') };
}

function addFixtureProps(
	compPath: string,
	collected: CollectedProps,
	applicableStates: readonly PlanState[],
	fixtureValuesFor: (c: string, p: string) => unknown[]
): void {
	for (const st of applicableStates) {
		for (const k of Object.keys(st.fixtureProps?.[compPath] ?? {})) {
			if (!VALID_ID_RE.test(k) || collected.propTypes.has(k)) continue;
			collected.propTypes.set(k, inferTsType(fixtureValuesFor(compPath, k)));
			collected.fieldProps.push(k);
		}
	}
}

function isForwardableChildAction(cb: PlanBinding): boolean {
	return cb.kind === 'action' && VALID_ID_RE.test(cb.prop);
}

function addChildActionProps(
	collected: CollectedProps,
	childPaths: readonly string[],
	byComponent: ReadonlyMap<string, PlanBinding[]>,
	isShell: boolean
): void {
	for (const cp of childPaths) {
		if (basename(cp, '.svelte') === 'PageHeading') continue;
		for (const cb of byComponent.get(cp) ?? []) {
			if (isForwardableChildAction(cb) && !collected.propTypes.has(cb.prop)) {
				collected.propTypes.set(cb.prop, '() => void');
			}
		}
	}
	if (isShell) {
		if (!collected.propTypes.has('pathname')) collected.propTypes.set('pathname', 'string');
		if (!collected.propTypes.has('children')) collected.propTypes.set('children', '() => void');
	}
}

function buildBodyLines(params: {
	compPath: string;
	plan: PlanShape;
	bindings: readonly PlanBinding[];
	byComponent: ReadonlyMap<string, PlanBinding[]>;
	childPaths: readonly string[];
	collected: CollectedProps;
	isPage: boolean;
	isShell: boolean;
	fixtureValuesFor: (c: string, p: string) => unknown[];
	usesTimeLabel: { value: boolean };
}): string[] {
	const { compPath, plan, bindings, byComponent, childPaths, collected, isPage, isShell, fixtureValuesFor, usesTimeLabel } = params;
	const allFieldProps = [...new Set([...collected.fieldProps, ...collected.uiLocalFields])];
	const firstArrayProp = allFieldProps.find((p) => isArrayFixture(fixtureValuesFor(compPath, p)));
	const firstObjProp = allFieldProps.find((p) => isObjectFixture(fixtureValuesFor(compPath, p)));
	const firstObjRec = firstObjProp ? firstObjectRecord(fixtureValuesFor(compPath, firstObjProp)) : undefined;
	const projectIdExpr = resolveProjectIdExpr(collected.propTypes, firstObjProp, firstObjRec, firstArrayProp);
	const itemIdSource = firstObjProp ? `${firstObjProp}.id` : 'id';
	const { crumbRoutes, nonCrumbRoutes } = splitExplorerRoutes(plan, collected.routeBindings);
	const cardChildren = childPaths.filter((p) => basename(p, '.svelte') !== 'PageHeading');
	const bodyLines: string[] = [];
	if (isPage) bodyLines.push(renderPageHeadingLine(plan.target, childPaths, byComponent, firstObjProp, firstObjRec));
	if (crumbRoutes.length) bodyLines.push(renderCrumbNav(crumbRoutes, collected.propTypes, projectIdExpr, itemIdSource));
	if (firstArrayProp) {
		const filterStates = plan.states.map((s) => ({
			name: s.name,
			fixtureProps: s.fixtureProps,
			notApplicable: typeof s.notApplicable === 'string' ? s.notApplicable : s.notApplicable ? 'not applicable' : undefined
		}));
		const filterField = resolvePlanFilterRules({ bindings: plan.bindings, states: filterStates }).find((r) => r.collectionProp === firstArrayProp)?.matchField;
		bodyLines.push(renderFirstArraySection(firstArrayProp, firstArrayRecord(fixtureValuesFor(compPath, firstArrayProp)), cardChildren, byComponent, collected.propTypes, projectIdExpr, nonCrumbRoutes, usesTimeLabel, filterField));
	} else {
		bodyLines.push(...cardChildren.map((cp) => renderChildTag(cp, firstObjProp, byComponent, collected.propTypes)));
	}
	for (const fp of new Set([...collected.fieldProps, ...collected.uiLocalFields])) {
		if (isShell && (fp === 'pathname' || fp === 'topbarActions')) continue;
		if (compPath.endsWith('/ChiefOfStaffWidget.svelte') && fp === 'session') continue;
		if ((plan.contextProps ?? []).some((cp) => cp.component === compPath && cp.prop === fp)) continue;
		if (fp !== firstArrayProp) bodyLines.push(renderRemainingField(fp, fixtureValuesFor(compPath, fp), usesTimeLabel));
	}
	bodyLines.push(...renderStandaloneRoutes(nonCrumbRoutes, firstArrayProp, plan.target === 'ProjectParts', projectIdExpr, itemIdSource));
	const usesActionButton = childPaths.some((cp) => basename(cp, '.svelte') === 'ActionButton');
	if (usesActionButton) {
		for (const prop of new Set([...collected.actionProps, ...collected.uiLocalActions])) {
			bodyLines.push(`<ActionButton label="${prop}" variant="secondary" busyLabel={null} disabledReason={null} href={null} ariaLabel={null} onClick={${prop}} />`);
		}
	} else {
		bodyLines.push(...renderActionButtons([...collected.actionProps, ...collected.uiLocalActions], bindings, isPage ? undefined : firstObjProp));
	}
	if (plan.target === 'ProjectParts') bodyLines.push(...renderOverviewSections(nonCrumbRoutes));
	if (isShell) bodyLines.push(`<main class="content" data-pathname={pathname}>{@render children?.()}</main>`);
	return bodyLines;
}

function synthesizeComponentFile(
	compPath: string,
	plan: PlanShape,
	byComponent: ReadonlyMap<string, PlanBinding[]>,
	allComponentPaths: readonly string[],
	applicableStates: readonly PlanState[],
	pagePath: string | undefined,
	classes: readonly string[]
): { path: string; content: string } {
	const bindings = byComponent.get(compPath) ?? [];
	const isShell = plan.target === 'HubPagesShell';
	const isPage = compPath === pagePath && plan.kind !== 'component' && !isShell;
	const usesTimeLabel = { value: false };
	const fixtureValuesFor = (c: string, p: string) => applicableStates.map((s) => s.fixtureProps?.[c]?.[p]).filter((v) => v !== undefined);
	const collected = collectBindingProps(compPath, bindings, fixtureValuesFor);
	const childPaths = compPath === pagePath && !isShell ? allComponentPaths.filter((p) => p !== compPath) : [];
	addFixtureProps(compPath, collected, applicableStates, fixtureValuesFor);
	addChildActionProps(collected, childPaths, byComponent, isShell);
	const imports = childPaths.map((cp) => `import ${basename(cp, '.svelte')} from '${relativeImport(compPath, cp)}';`);
	const propDecls = [...collected.propTypes.entries()].map(([k, t]) => `${k}?: ${t}`);
	const scriptLines = propDecls.length ? [`let { ${[...collected.propTypes.keys()].join(', ')} }: { ${propDecls.join('; ')} } = $props();`] : [];
	if (applicableStates.some((s) => Boolean(s.reach)) || collected.uiLocalActions.length > 0) scriptLines.push(`let localState = $state('');`);
	const bodyLines = buildBodyLines({ compPath, plan, bindings, byComponent, childPaths, collected, isPage, isShell, fixtureValuesFor, usesTimeLabel });
	if (usesTimeLabel.value) imports.unshift(`import { timeLabel } from '$reports/helpers/strings/formatTime';`);
	return formatSvelteFile(compPath, isPage, classes, imports, scriptLines, bodyLines);
}

export function synthesizeCanonicalSvelteBundle(
	plan: PlanShape,
	options: { reusedPaths?: ReadonlySet<string> } = {}
): { files: Array<{ path: string; content: string }> } {
	const reused = options.reusedPaths ?? new Set<string>();
	const byComponent = new Map<string, PlanBinding[]>();
	for (const b of plan.bindings) {
		const list = byComponent.get(b.component) ?? [];
		list.push(b);
		byComponent.set(b.component, list);
	}
	const applicableStates = plan.states.filter((s) => !s.notApplicable);
	const allComponentPaths = [...byComponent.keys()];
	const pagePath = allComponentPaths.find((p) => p.includes('/pages/') || /Page\.svelte$/i.test(p)) ?? allComponentPaths[0];
	const classes = designClasses(plan);
	const files = allComponentPaths
		.filter((compPath) => !reused.has(compPath))
		.map((compPath) => synthesizeComponentFile(compPath, plan, byComponent, allComponentPaths, applicableStates, pagePath, classes));
	return { files };
}
