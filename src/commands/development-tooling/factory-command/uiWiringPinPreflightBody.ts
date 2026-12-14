import { basename } from 'node:path';
import type { PlanBinding, PlanShape } from './uiWiringPinPreflight.types';
import { expandRouteHref, firstArrayRecord, isArrayFixture, isObjectFixture, firstObjectRecord, renderRecordFields } from './uiWiringPinPreflightTypes';

function pickTitleKey(rec: Record<string, unknown> | undefined): string {
	if (!rec) return 'id';
	for (const k of ['title', 'name', 'question']) if (k in rec) return k;
	return 'id';
}

export function renderPageHeadingLine(
	target: string,
	childPaths: readonly string[],
	byComponent: ReadonlyMap<string, PlanBinding[]>,
	firstObjProp: string | undefined,
	firstObjRec: Record<string, unknown> | undefined
): string {
	const headingPath = childPaths.find((p) => basename(p, '.svelte') === 'PageHeading');
	if (!headingPath) return `<h1>${target}</h1>`;
	const titleBinding = (byComponent.get(headingPath) ?? []).find(
		(b) => b.kind === 'field' && b.prop === 'title' && b.factory !== 'ui-local'
	);
	if (!titleBinding || !firstObjProp) return `<PageHeading title="${target}" />`;
	return `<PageHeading title={${firstObjProp}?.${pickTitleKey(firstObjRec)} ?? "${target}"} />`;
}

export function resolveProjectIdExpr(
	propTypes: ReadonlyMap<string, string>,
	firstObjProp: string | undefined,
	firstObjRec: Record<string, unknown> | undefined,
	firstArrayProp: string | undefined
): string {
	if (propTypes.has('projectId')) return 'projectId';
	if (propTypes.has('overview')) return 'overview.projectId';
	if (propTypes.has('part')) return 'part.projectId';
	if (firstObjProp && firstObjRec && 'projectId' in firstObjRec) return `${firstObjProp}.projectId`;
	if (firstObjProp) return `${firstObjProp}.id`;
	return firstArrayProp ? `${firstArrayProp}[0].projectId` : 'projectId';
}

export function renderChildTag(
	cp: string,
	primaryVal: string | undefined,
	byComponent: ReadonlyMap<string, PlanBinding[]>,
	propTypes: ReadonlyMap<string, string>
): string {
	const childName = basename(cp, '.svelte');
	const childBindings = byComponent.get(cp) ?? [];
	const passAttrs: string[] = [];
	const primaryField = childBindings.find((b) => b.kind === 'field')?.prop;
	if (primaryVal && primaryField) passAttrs.push(`${primaryField}={${primaryVal}}`);
	for (const ca of childBindings.filter((b) => b.kind === 'action')) {
		if (propTypes.has(ca.prop)) passAttrs.push(`${ca.prop}={${ca.prop}}`);
	}
	return `<${childName} ${passAttrs.join(' ')} />`;
}

function rowProjectExpr(propTypes: ReadonlyMap<string, string>, sampleRow: Record<string, unknown> | undefined, fallback: string): string {
	if (propTypes.has('projectId')) return 'projectId';
	return sampleRow && 'projectId' in sampleRow ? 'row.projectId' : fallback;
}

export function renderFirstArraySection(
	firstArrayProp: string,
	sampleRow: Record<string, unknown> | undefined,
	cardChildren: readonly string[],
	byComponent: ReadonlyMap<string, PlanBinding[]>,
	propTypes: ReadonlyMap<string, string>,
	projectIdExpr: string,
	nonCrumbRoutes: readonly PlanBinding[],
	usesTimeLabel: { value: boolean },
	filterMatchField?: string
): string {
	const rowAlias = firstArrayProp === 'entries' ? 'entry' : 'row';
	const rowIdExpr = sampleRow && 'id' in sampleRow ? `${rowAlias}.id` : `${rowAlias}.projectId`;
	const rowProjExpr = rowProjectExpr(propTypes, sampleRow, projectIdExpr);
	const inner: string[] = cardChildren.length
		? cardChildren.map((cp) => renderChildTag(cp, rowAlias, byComponent, propTypes))
		: [sampleRow ? `<div>${renderRecordFields(rowAlias, sampleRow, usesTimeLabel)}</div>` : `<div>{String(${rowAlias})}</div>`];
	for (const r of nonCrumbRoutes.filter((x) => /:[A-Za-z]\w*/.test(x.route ?? x.step))) {
		inner.push(`<a href=${expandRouteHref(r.route ?? r.step, rowProjExpr, rowIdExpr, sampleRow, rowAlias)}>${r.label || 'Open'}</a>`);
	}
	const body = filterMatchField
		? `{#if !localState || ${rowAlias}.${filterMatchField} === localState}${inner.join('\n')}{/if}`
		: inner.join('\n');
	return `<div data-field="${firstArrayProp}">{#each ${firstArrayProp} as ${rowAlias}}${body}{/each}</div>`;
}

export function renderRemainingField(fp: string, vals: unknown[], usesTimeLabel: { value: boolean }): string {
	if (isArrayFixture(vals)) {
		const rec = firstArrayRecord(vals);
		return `<div data-field="${fp}">{#each ${fp} as item}<div>${rec ? renderRecordFields('item', rec, usesTimeLabel) : '{String(item)}'}</div>{/each}</div>`;
	}
	if (isObjectFixture(vals)) {
		const rec = firstObjectRecord(vals);
		return `<div data-field="${fp}">{#if ${fp}}${rec ? renderRecordFields(fp, rec, usesTimeLabel) : `{${fp} ? 'loaded' : ''}`}{/if}</div>`;
	}
	if (/At$/.test(fp)) {
		usesTimeLabel.value = true;
		return `<span data-field="${fp}">{${fp} ? timeLabel(${fp}) : ''}</span>`;
	}
	return `<span data-field="${fp}">{${fp} ?? ''}</span>`;
}

export function renderOverviewSections(nonCrumbRoutes: readonly PlanBinding[]): string[] {
	const partDetailLinks = nonCrumbRoutes
		.filter((r) => /:(?:partId|pageId|componentId|factoryId)\b/.test(r.route ?? r.step))
		.map((r) => `<a href=${expandRouteHref(r.route ?? r.step, 'overview.projectId', 'row.id')}>{row.title}</a>`)
		.join('');
	return (['pages', 'components', 'factories'] as const).map(
		(kind) => `<section id="${kind}">{#if overview?.changedParts?.length}{#each overview.changedParts as row}${partDetailLinks}{/each}{:else}<p>No ${kind} yet</p>{/if}</section>`
	);
}

export function renderCrumbNav(
	crumbRoutes: readonly PlanBinding[],
	propTypes: ReadonlyMap<string, string>,
	projectIdExpr: string,
	itemIdSource: string
): string {
	const nameExpr = propTypes.has('overview') ? "overview?.projectName || 'Project'" : propTypes.has('part') ? "part?.projectName || 'Project'" : "'Project'";
	const links = crumbRoutes.map((r, idx) => {
		const href = expandRouteHref(r.route ?? r.step, projectIdExpr, itemIdSource);
		return `<a href=${href}>${idx === 1 ? `{${nameExpr}}` : r.label || 'Link'}</a>`;
	});
	return `<nav class="ex-crumb" aria-label="Breadcrumb">${links.join('')}</nav>`;
}

export function renderStandaloneRoutes(
	nonCrumbRoutes: readonly PlanBinding[],
	firstArrayProp: string | undefined,
	isOverview: boolean,
	projectIdExpr: string,
	itemIdSource: string
): string[] {
	const out: string[] = [];
	for (const r of nonCrumbRoutes) {
		const route = r.route ?? r.step;
		if (firstArrayProp && /:[A-Za-z]\w*/.test(route)) continue;
		if (isOverview && /:(?:partId|pageId|componentId|factoryId)\b/.test(route)) continue;
		out.push(`<a href=${expandRouteHref(route, projectIdExpr, itemIdSource)}>${r.label || 'Open'}</a>`);
	}
	return out;
}

export function renderActionButtons(
	actionNames: readonly string[],
	bindings: readonly PlanBinding[],
	recordProp?: string
): string[] {
	const out: string[] = [];
	for (const ap of new Set(actionNames)) {
		const b = bindings.find((x) => x.kind === 'action' && x.prop === ap);
		if (!b) continue;
		const handler = recordProp ? `() => ${ap}(${recordProp})` : ap;
		out.push(`<button type="button" data-action="${ap}" onclick={${handler}}>${b.label || ap}</button>`);
	}
	return out;
}

export function formatSvelteFile(
	compPath: string,
	isPage: boolean,
	classes: readonly string[],
	imports: readonly string[],
	scriptLines: readonly string[],
	bodyLines: readonly string[]
): { path: string; content: string } {
	const rootTag = isPage ? 'main' : 'section';
	const classAttr = classes.length ? ` class="${classes.slice(0, 3).join(' ')}"` : '';
	const css = isPage
		? `${rootTag} { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; }`
		: `${rootTag} { width: 100%; box-sizing: border-box; }`;
	return {
		path: compPath,
		content: [
			'<script lang="ts">',
			...imports.map((l) => `\t${l}`),
			...scriptLines.map((l) => `\t${l}`),
			'</script>',
			'',
			`<${rootTag} data-part="${basename(compPath, '.svelte')}"${classAttr}>`,
			...bodyLines.map((l) => `\t${l}`),
			`</${rootTag}>`,
			'',
			'<style>',
			`\t${css}`,
			'</style>',
			''
		].join('\n')
	};
}

export function splitExplorerRoutes(plan: PlanShape, routeBindings: readonly PlanBinding[]) {
	const isExplorer = /^Project(?:Parts|Pages|Components|Factories|PageDetail|ComponentDetail|FactoryDetail)$/.test(plan.target);
	return {
		crumbRoutes: isExplorer ? routeBindings.filter((r) => /ex-crumb/.test(r.selector)) : [],
		nonCrumbRoutes: isExplorer ? routeBindings.filter((r) => !/ex-crumb/.test(r.selector)) : [...routeBindings]
	};
}
